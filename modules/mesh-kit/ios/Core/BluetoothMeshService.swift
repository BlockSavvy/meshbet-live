import CoreBluetooth
import CryptoKit
import Foundation

protocol BluetoothMeshServiceDelegate: AnyObject {
  func meshService(_ service: BluetoothMeshService, didChangeState state: String, bluetooth: String)
  func meshService(_ service: BluetoothMeshService, didConnect peer: [String: Any])
  func meshService(_ service: BluetoothMeshService, didDisconnect peer: [String: Any])
  func meshService(_ service: BluetoothMeshService, didReceive message: [String: Any])
}

final class BluetoothMeshService: NSObject {
  static let defaultServiceUUID = CBUUID(string: "F47B5E2D-4A9E-4C5A-9B3F-8E1D2C3A4B5C")
  static let characteristicUUID = CBUUID(string: "A1B2C3D4-E5F6-7890-ABCD-EF1234567890")

  weak var delegate: BluetoothMeshServiceDelegate?

  private let queue = DispatchQueue(label: "expo.modules.meshkit.ble")
  private var central: CBCentralManager?
  private var peripheralManager: CBPeripheralManager?
  private var meshCharacteristic: CBMutableCharacteristic?
  private var serviceUUID = BluetoothMeshService.defaultServiceUUID

  private var identity: MeshIdentity?
  private var nickname = "mesh"
  private var running = false

  private var discovered: [UUID: CBPeripheral] = [:]
  private var connectedCentrals: [UUID: CBPeripheral] = [:]
  private var subscribedCentrals: [UUID: CBCentral] = [:]
  private var writeCharacteristics: [UUID: CBCharacteristic] = [:]
  private var inboundBuffers: [UUID: Data] = [:]

  private var peers: [String: PeerRecord] = [:]
  private var sessions: [String: NoiseSession] = [:]
  private var pendingPrivate: [String: [String]] = [:]
  private var seen = Set<String>()
  private var seenOrder: [String] = []
  private let assembler = FragmentAssembler()
  private var announceTimer: DispatchSourceTimer?

  private struct PeerRecord {
    var peerID: String
    var nickname: String
    var rssi: Int?
    var noisePublicKey: Data
    var signingPublicKey: Data
    var lastSeen: Date
  }

  func start(nickname: String, meshId: String?) throws {
    try assertBluetoothUsageDescriptionsPresent()
    let loadedIdentity = try IdentityStore.loadOrCreate()
    queue.sync {
      if running {
        stopLocked()
      }
      self.nickname = nickname
      if let meshId, let uuid = UUID(uuidString: meshId) {
        serviceUUID = CBUUID(nsuuid: uuid)
      } else {
        serviceUUID = BluetoothMeshService.defaultServiceUUID
      }
      identity = loadedIdentity
      running = true
      emitState("starting", bluetooth: "unknown")
    }

    // Foreground-only mesh: do not pass restore identifiers. iOS throws
    // NSInternalInconsistencyException if CBCentralManager/CBPeripheralManager
    // are created with restore IDs unless UIBackgroundModes includes
    // bluetooth-central / bluetooth-peripheral.
    // Create managers off the BLE queue so CoreBluetooth cannot deadlock
    // if it synchronously queries that queue during initialization.
    let nextCentral = CBCentralManager(
      delegate: self,
      queue: queue,
      options: [CBCentralManagerOptionShowPowerAlertKey: true]
    )
    let nextPeripheral = CBPeripheralManager(
      delegate: self,
      queue: queue,
      options: nil
    )
    queue.sync {
      guard running else { return }
      central = nextCentral
      peripheralManager = nextPeripheral
      startAnnounceTimer()
      // Stay in starting until Core Bluetooth reports poweredOn. start() returning
      // only means the managers exist; scanning begins in centralManagerDidUpdateState.
      emitState(bluetoothStateName(nextCentral.state), bluetooth: bluetoothAdapterName(nextCentral.state))
    }
  }

  func stop() {
    queue.sync {
      stopLocked()
    }
  }

  func sendBroadcast(_ content: String, channel: String?) {
    queue.async {
      self.broadcastPublic(content: content, channel: channel)
    }
  }

  func sendPrivate(_ content: String, peerID: String) {
    queue.async {
      self.sendPrivateLocked(content: content, peerID: peerID)
    }
  }

  func currentPeers() -> [[String: Any]] {
    queue.sync {
      peers.values.map { peerPayload($0) }
    }
  }

  func bluetoothStatus() -> String {
    queue.sync {
      if let central {
        return bluetoothAdapterName(central.state)
      }
      if let peripheralManager {
        return bluetoothAdapterName(peripheralManager.state)
      }
      return running ? "unknown" : "unknown"
    }
  }

  func localIdentity() -> [String: Any] {
    queue.sync {
      guard let identity else {
        return ["peerID": "", "nickname": nickname]
      }
      return [
        "peerID": identity.peerIDHex,
        "nickname": nickname,
        "fingerprint": identity.fingerprint,
        "noisePublicKey": BinaryProtocol.hex(identity.noisePublicKey),
        "signingPublicKey": BinaryProtocol.hex(identity.signingPublicKey),
      ]
    }
  }

  private func startAnnounceTimer() {
    announceTimer?.cancel()
    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(deadline: .now() + 0.4, repeating: 8)
    timer.setEventHandler { [weak self] in
      self?.sendAnnounce()
    }
    timer.resume()
    announceTimer = timer
  }

  private func sendAnnounce() {
    guard running, let identity else { return }
    let payload = AnnounceCodec.encode(
      AnnouncePayload(
        nickname: nickname,
        noisePublicKey: identity.noisePublicKey,
        signingPublicKey: identity.signingPublicKey
      )
    )
    var packet = MeshPacket(
      type: MessageType.announce.rawValue,
      ttl: 3,
      timestamp: nowMillis(),
      senderID: identity.peerID,
      payload: payload
    )
    packet.signature = sign(packet)
    flood(packet)
  }

  private func sendLeave() {
    guard let identity else { return }
    var packet = MeshPacket(
      type: MessageType.leave.rawValue,
      ttl: 3,
      timestamp: nowMillis(),
      senderID: identity.peerID,
      payload: Data()
    )
    packet.signature = sign(packet)
    flood(packet)
  }

  private func broadcastPublic(content: String, channel: String?) {
    guard let identity else { return }
    var body: [String: Any] = ["content": content]
    if let channel { body["channel"] = channel }
    let payload = (try? JSONSerialization.data(withJSONObject: body)) ?? Data(content.utf8)
    var packet = MeshPacket(
      type: MessageType.message.rawValue,
      ttl: 7,
      timestamp: nowMillis(),
      senderID: identity.peerID,
      payload: payload
    )
    packet.signature = sign(packet)
    flood(packet)
    emitLocalEcho(content: content, channel: channel, isPrivate: false, encrypted: false, ttl: 7)
  }

  private func sendPrivateLocked(content: String, peerID: String) {
    guard identity != nil else { return }
    if let session = sessions[peerID], session.established {
      transmitEncrypted(content: content, peerID: peerID, session: session)
      return
    }
    pendingPrivate[peerID, default: []].append(content)
    beginHandshake(with: peerID)
  }

  private func beginHandshake(with peerID: String) {
    guard let identity, sessions[peerID] == nil else { return }
    let session = NoiseSession(role: .initiator, staticKey: identity.noisePrivateKey)
    sessions[peerID] = session
    do {
      let message = try session.writeHandshakeMessage()
      var packet = MeshPacket(
        type: MessageType.noiseHandshake.rawValue,
        ttl: 7,
        timestamp: nowMillis(),
        senderID: identity.peerID,
        recipientID: BinaryProtocol.dataFromHex(peerID),
        payload: message
      )
      packet.signature = sign(packet)
      flood(packet)
    } catch {
      sessions.removeValue(forKey: peerID)
    }
  }

  private func transmitEncrypted(content: String, peerID: String, session: NoiseSession) {
    guard let identity else { return }
    do {
      let ciphertext = try session.encrypt(Data(content.utf8))
      var packet = MeshPacket(
        type: MessageType.noiseEncrypted.rawValue,
        ttl: 7,
        timestamp: nowMillis(),
        senderID: identity.peerID,
        recipientID: BinaryProtocol.dataFromHex(peerID),
        payload: ciphertext
      )
      packet.signature = sign(packet)
      flood(packet)
    } catch {
      // Session may need to be renegotiated on the next send.
    }
  }

  private func flood(_ packet: MeshPacket, excluding: UUID? = nil) {
    guard let frame = BinaryProtocol.encode(packet) else { return }
    let mtu = currentMTU()
    if frame.count > mtu {
      let fragmentID = Data((0..<8).map { _ in UInt8.random(in: 0...255) })
      let parts = Fragmenter.fragment(frame: frame, originalType: packet.type, fragmentID: fragmentID)
      for part in parts {
        var fragmentPacket = MeshPacket(
          type: MessageType.fragment.rawValue,
          ttl: packet.ttl,
          timestamp: packet.timestamp,
          senderID: packet.senderID,
          payload: part
        )
        fragmentPacket.signature = sign(fragmentPacket)
        if let encoded = BinaryProtocol.encode(fragmentPacket, compress: false) {
          write(encoded, excluding: excluding)
        }
      }
      return
    }
    write(frame, excluding: excluding)
  }

  private func write(_ data: Data, excluding: UUID?) {
    if let characteristic = meshCharacteristic {
      for central in subscribedCentrals.values where central.identifier != excluding {
        peripheralManager?.updateValue(data, for: characteristic, onSubscribedCentrals: [central])
      }
    }
    for (id, peripheral) in connectedCentrals where id != excluding {
      if let characteristic = writeCharacteristics[id] {
        let type: CBCharacteristicWriteType = characteristic.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
        peripheral.writeValue(data, for: characteristic, type: type)
      }
    }
  }

  private func currentMTU() -> Int {
    let values = connectedCentrals.values.map { $0.maximumWriteValueLength(for: .withoutResponse) }
    let minValue = values.min() ?? 185
    return max(64, minValue)
  }

  private func handleIncoming(_ data: Data, from link: UUID?, rssi: Int?) {
    inboundBuffers[link ?? UUID(), default: Data()].append(data)
    // BLE writes are treated as complete frames; reassembly of fragments happens at packet layer.
    guard let packet = BinaryProtocol.decode(data) else { return }
    process(packet, from: link, rssi: rssi)
  }

  private func process(_ packet: MeshPacket, from link: UUID?, rssi: Int?) {
    let digest = seenKey(packet)
    if seen.contains(digest) { return }
    remember(digest)

    if packet.type == MessageType.fragment.rawValue {
      if let frame = assembler.push(packet.payload), let inner = BinaryProtocol.decode(frame) {
        process(inner, from: link, rssi: rssi)
      }
      if packet.ttl > 1 {
        var relay = packet
        relay.ttl -= 1
        flood(relay, excluding: link)
      }
      return
    }

    if packet.ttl > 1 {
      var relay = packet
      relay.ttl -= 1
      flood(relay, excluding: link)
    }

    guard let identity else { return }
    if packet.senderID == identity.peerID { return }

    switch packet.type {
    case MessageType.announce.rawValue:
      handleAnnounce(packet, rssi: rssi)
    case MessageType.leave.rawValue:
      handleLeave(packet)
    case MessageType.message.rawValue:
      handlePublicMessage(packet)
    case MessageType.noiseHandshake.rawValue:
      handleHandshake(packet)
    case MessageType.noiseEncrypted.rawValue:
      handleEncrypted(packet)
    default:
      break
    }
  }

  private func handleAnnounce(_ packet: MeshPacket, rssi: Int?) {
    guard verify(packet), let announce = AnnounceCodec.decode(packet.payload) else { return }
    let peerID = BinaryProtocol.hex(packet.senderID)
    let isNew = peers[peerID] == nil
    peers[peerID] = PeerRecord(
      peerID: peerID,
      nickname: announce.nickname,
      rssi: rssi,
      noisePublicKey: announce.noisePublicKey,
      signingPublicKey: announce.signingPublicKey,
      lastSeen: Date()
    )
    if isNew, let record = peers[peerID] {
      delegate?.meshService(self, didConnect: peerPayload(record))
    }
  }

  private func handleLeave(_ packet: MeshPacket) {
    let peerID = BinaryProtocol.hex(packet.senderID)
    guard let peer = peers.removeValue(forKey: peerID) else { return }
    sessions.removeValue(forKey: peerID)
    delegate?.meshService(self, didDisconnect: [
      "peerID": peer.peerID,
      "nickname": peer.nickname,
    ] as [String: Any])
  }

  private func handlePublicMessage(_ packet: MeshPacket) {
    guard verify(packet) else { return }
    let peerID = BinaryProtocol.hex(packet.senderID)
    var content = String(data: packet.payload, encoding: .utf8) ?? ""
    var channel: String?
    if let json = try? JSONSerialization.jsonObject(with: packet.payload) as? [String: Any],
       let body = json["content"] as? String {
      content = body
      channel = json["channel"] as? String
    }
    emitMessage(
      content: content,
      senderPeerID: peerID,
      nickname: peers[peerID]?.nickname ?? peerID,
      recipientPeerID: nil,
      isPrivate: false,
      encrypted: false,
      ttl: packet.ttl,
      version: packet.version,
      timestamp: packet.timestamp,
      channel: channel
    )
  }

  private func handleHandshake(_ packet: MeshPacket) {
    guard let identity else { return }
    let peerID = BinaryProtocol.hex(packet.senderID)
    let addressedToMe = packet.recipientID == nil || packet.recipientID == identity.peerID
    guard addressedToMe else { return }

    do {
      if sessions[peerID] == nil {
        let session = NoiseSession(role: .responder, staticKey: identity.noisePrivateKey)
        sessions[peerID] = session
        _ = try session.readHandshakeMessage(packet.payload)
        let response = try session.writeHandshakeMessage()
        var reply = MeshPacket(
          type: MessageType.noiseHandshake.rawValue,
          ttl: 7,
          timestamp: nowMillis(),
          senderID: identity.peerID,
          recipientID: packet.senderID,
          payload: response
        )
        reply.signature = sign(reply)
        flood(reply)
        return
      }

      guard let session = sessions[peerID] else { return }
      _ = try session.readHandshakeMessage(packet.payload)
      if !session.established {
        let finish = try session.writeHandshakeMessage()
        var reply = MeshPacket(
          type: MessageType.noiseHandshake.rawValue,
          ttl: 7,
          timestamp: nowMillis(),
          senderID: identity.peerID,
          recipientID: packet.senderID,
          payload: finish
        )
        reply.signature = sign(reply)
        flood(reply)
      }
      flushPending(peerID: peerID)
    } catch {
      sessions.removeValue(forKey: peerID)
    }
  }

  private func handleEncrypted(_ packet: MeshPacket) {
    guard let identity else { return }
    if let recipient = packet.recipientID, recipient != identity.peerID { return }
    let peerID = BinaryProtocol.hex(packet.senderID)
    guard let session = sessions[peerID], session.established else { return }
    do {
      let plain = try session.decrypt(packet.payload)
      let content = String(data: plain, encoding: .utf8) ?? ""
      emitMessage(
        content: content,
        senderPeerID: peerID,
        nickname: peers[peerID]?.nickname ?? peerID,
        recipientPeerID: identity.peerIDHex,
        isPrivate: true,
        encrypted: true,
        ttl: packet.ttl,
        version: packet.version,
        timestamp: packet.timestamp,
        channel: nil
      )
    } catch {
      // Drop frames that fail authentication.
    }
  }

  private func flushPending(peerID: String) {
    guard let session = sessions[peerID], session.established else { return }
    let queued = pendingPrivate.removeValue(forKey: peerID) ?? []
    for content in queued {
      transmitEncrypted(content: content, peerID: peerID, session: session)
    }
  }

  private func sign(_ packet: MeshPacket) -> Data? {
    guard let identity else { return nil }
    let bytes = BinaryProtocol.signingBytes(for: packet)
    return try? identity.signingPrivateKey.signature(for: bytes)
  }

  private func verify(_ packet: MeshPacket) -> Bool {
    guard let signature = packet.signature else { return packet.type == MessageType.noiseHandshake.rawValue }
    let peerID = BinaryProtocol.hex(packet.senderID)
    guard let peer = peers[peerID] ?? (packet.type == MessageType.announce.rawValue ? nil : nil) else {
      if packet.type == MessageType.announce.rawValue, let announce = AnnounceCodec.decode(packet.payload) {
        let key = try? Curve25519.Signing.PublicKey(rawRepresentation: announce.signingPublicKey)
        return key?.isValidSignature(signature, for: BinaryProtocol.signingBytes(for: packet)) ?? false
      }
      return false
    }
    let key = try? Curve25519.Signing.PublicKey(rawRepresentation: peer.signingPublicKey)
    return key?.isValidSignature(signature, for: BinaryProtocol.signingBytes(for: packet)) ?? false
  }

  private func emitMessage(
    content: String,
    senderPeerID: String,
    nickname: String,
    recipientPeerID: String?,
    isPrivate: Bool,
    encrypted: Bool,
    ttl: UInt8,
    version: UInt8,
    timestamp: UInt64,
    channel: String?
  ) {
    var payload: [String: Any] = [
      "id": "\(senderPeerID)-\(timestamp)-\(content.hashValue)",
      "content": content,
      "senderPeerID": senderPeerID,
      "senderNickname": nickname,
      "isPrivate": isPrivate,
      "isEncrypted": encrypted,
      "receivedAt": Int(Date().timeIntervalSince1970 * 1000),
      "timestamp": Int(timestamp),
      "ttl": Int(ttl),
      "hops": max(0, 7 - Int(ttl)),
      "protocolVersion": Int(version),
    ]
    if let recipientPeerID { payload["recipientPeerID"] = recipientPeerID }
    if let channel { payload["channel"] = channel }
    delegate?.meshService(self, didReceive: payload)
  }

  private func emitLocalEcho(content: String, channel: String?, isPrivate: Bool, encrypted: Bool, ttl: UInt8) {
    // Local echo is handled in JS so the native layer only emits remote traffic.
    _ = (content, channel, isPrivate, encrypted, ttl)
  }

  private func emitState(_ state: String, bluetooth: String? = nil) {
    let adapter = bluetooth ?? currentBluetoothStatusLocked()
    delegate?.meshService(self, didChangeState: state, bluetooth: adapter)
  }

  private func currentBluetoothStatusLocked() -> String {
    if let central {
      return bluetoothAdapterName(central.state)
    }
    if let peripheralManager {
      return bluetoothAdapterName(peripheralManager.state)
    }
    return "unknown"
  }

  private func seenKey(_ packet: MeshPacket) -> String {
    "\(BinaryProtocol.hex(packet.senderID)):\(packet.timestamp):\(packet.type):\(packet.payload.hashValue)"
  }

  private func remember(_ key: String) {
    seen.insert(key)
    seenOrder.append(key)
    if seenOrder.count > 1000 {
      let oldest = seenOrder.removeFirst()
      seen.remove(oldest)
    }
  }

  private func nowMillis() -> UInt64 {
    UInt64(Date().timeIntervalSince1970 * 1000)
  }

  private func stopLocked() {
    guard running || central != nil || peripheralManager != nil else {
      emitState("stopped", bluetooth: "unknown")
      return
    }
    running = false
    announceTimer?.cancel()
    announceTimer = nil
    sendLeave()
    central?.stopScan()
    for peripheral in connectedCentrals.values {
      central?.cancelPeripheralConnection(peripheral)
    }
    peripheralManager?.stopAdvertising()
    peripheralManager?.removeAllServices()
    discovered.removeAll()
    connectedCentrals.removeAll()
    subscribedCentrals.removeAll()
    writeCharacteristics.removeAll()
    inboundBuffers.removeAll()
    peers.removeAll()
    sessions.removeAll()
    pendingPrivate.removeAll()
    meshCharacteristic = nil
    central = nil
    peripheralManager = nil
    emitState("stopped")
  }

  private func peerPayload(_ peer: PeerRecord) -> [String: Any] {
    var payload: [String: Any] = [
      "peerID": peer.peerID,
      "nickname": peer.nickname,
      "fingerprint": SHA256.hash(data: peer.noisePublicKey).map { String(format: "%02x", $0) }.joined(),
    ]
    if let rssi = peer.rssi {
      payload["rssi"] = rssi
    }
    return payload
  }

  private func assertBluetoothUsageDescriptionsPresent() throws {
    let info = Bundle.main.infoDictionary ?? [:]
    let always = (info["NSBluetoothAlwaysUsageDescription"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    let peripheral = (info["NSBluetoothPeripheralUsageDescription"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    if always.isEmpty {
      throw NSError(
        domain: "MeshKit.Bluetooth",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "Missing NSBluetoothAlwaysUsageDescription in Info.plist"]
      )
    }
    if peripheral.isEmpty {
      throw NSError(
        domain: "MeshKit.Bluetooth",
        code: 2,
        userInfo: [NSLocalizedDescriptionKey: "Missing NSBluetoothPeripheralUsageDescription in Info.plist"]
      )
    }
  }

  private func bluetoothStateName(_ state: CBManagerState) -> String {
    switch state {
    case .poweredOn: return "scanning"
    case .poweredOff: return "error"
    case .unauthorized: return "error"
    case .unsupported: return "error"
    case .resetting: return "starting"
    case .unknown: return "starting"
    @unknown default: return "error"
    }
  }

  private func bluetoothAdapterName(_ state: CBManagerState) -> String {
    switch state {
    case .poweredOn: return "poweredOn"
    case .poweredOff: return "poweredOff"
    case .unauthorized: return "unauthorized"
    case .unsupported: return "unsupported"
    case .resetting: return "resetting"
    case .unknown: return "unknown"
    @unknown default: return "unknown"
    }
  }
}

extension BluetoothMeshService: CBCentralManagerDelegate {
  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    guard running else { return }
    emitState(bluetoothStateName(central.state), bluetooth: bluetoothAdapterName(central.state))
    guard central.state == .poweredOn else { return }
    central.scanForPeripherals(withServices: [serviceUUID], options: [
      CBCentralManagerScanOptionAllowDuplicatesKey: false,
    ])
  }

  func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
    discovered[peripheral.identifier] = peripheral
    peripheral.delegate = self
    if peripheral.state == .disconnected {
      central.connect(peripheral, options: nil)
    }
  }

  func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
    connectedCentrals[peripheral.identifier] = peripheral
    peripheral.discoverServices([serviceUUID])
    emitState("connected", bluetooth: "poweredOn")
  }

  func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
    connectedCentrals.removeValue(forKey: peripheral.identifier)
    writeCharacteristics.removeValue(forKey: peripheral.identifier)
    if running {
      central.connect(peripheral, options: nil)
    }
  }
}

extension BluetoothMeshService: CBPeripheralDelegate {
  func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    peripheral.services?.forEach { service in
      peripheral.discoverCharacteristics([BluetoothMeshService.characteristicUUID], for: service)
    }
  }

  func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    service.characteristics?.forEach { characteristic in
      writeCharacteristics[peripheral.identifier] = characteristic
      peripheral.setNotifyValue(true, for: characteristic)
      peripheral.readValue(for: characteristic)
    }
    sendAnnounce()
  }

  func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
    guard let data = characteristic.value else { return }
    handleIncoming(data, from: peripheral.identifier, rssi: nil)
  }
}

extension BluetoothMeshService: CBPeripheralManagerDelegate {
  func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
    guard running else { return }
    if peripheral.state != .poweredOn {
      emitState(bluetoothStateName(peripheral.state), bluetooth: bluetoothAdapterName(peripheral.state))
      return
    }
    let characteristic = CBMutableCharacteristic(
      type: BluetoothMeshService.characteristicUUID,
      properties: [.read, .write, .writeWithoutResponse, .notify],
      value: nil,
      permissions: [.readable, .writeable]
    )
    meshCharacteristic = characteristic
    let service = CBMutableService(type: serviceUUID, primary: true)
    service.characteristics = [characteristic]
    peripheral.removeAllServices()
    peripheral.add(service)
  }

  func peripheralManager(_ peripheral: CBPeripheralManager, didAdd service: CBService, error: Error?) {
    guard running, error == nil else { return }
    peripheral.startAdvertising([
      CBAdvertisementDataServiceUUIDsKey: [serviceUUID],
      CBAdvertisementDataLocalNameKey: String(nickname.prefix(8)),
    ])
  }

  func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, didSubscribeTo characteristic: CBCharacteristic) {
    subscribedCentrals[central.identifier] = central
    sendAnnounce()
  }

  func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, didUnsubscribeFrom characteristic: CBCharacteristic) {
    subscribedCentrals.removeValue(forKey: central.identifier)
  }

  func peripheralManager(_ peripheral: CBPeripheralManager, didReceiveWrite requests: [CBATTRequest]) {
    for request in requests {
      if let data = request.value {
        handleIncoming(data, from: request.central.identifier, rssi: nil)
      }
      peripheral.respond(to: request, withResult: .success)
    }
  }

  func peripheralManager(_ peripheral: CBPeripheralManager, didReceiveRead request: CBATTRequest) {
    request.value = Data()
    peripheral.respond(to: request, withResult: .success)
  }
}
