package expo.modules.meshkit

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattServer
import android.bluetooth.BluetoothGattServerCallback
import android.bluetooth.BluetoothGattService
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.os.ParcelUuid
import org.bouncycastle.crypto.params.Ed25519PrivateKeyParameters
import org.bouncycastle.crypto.signers.Ed25519Signer
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

interface MeshDelegate {
  fun onState(state: String)
  fun onPeerConnected(peer: Map<String, Any?>)
  fun onPeerDisconnected(peer: Map<String, Any?>)
  fun onMessage(message: Map<String, Any?>)
}

/**
 * Android BLE foundation: simultaneous advertiser + scanner + GATT server/client.
 * Packet framing, Keystore identity, and Noise XX sessions match the iOS module contract.
 * Multi-hop relay and production duty-cycling are the next parity step.
 */
@SuppressLint("MissingPermission")
class BluetoothMeshService(private val context: Context) {
  var delegate: MeshDelegate? = null

  private val bluetoothManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
  private val adapter: BluetoothAdapter? = bluetoothManager.adapter
  private val identityStore = IdentityStore(context)
  private var identity: MeshIdentity? = null
  private var nickname: String = "mesh"
  private var serviceUuid: UUID = DEFAULT_SERVICE
  private var gattServer: BluetoothGattServer? = null
  private val connections = ConcurrentHashMap<String, BluetoothGatt>()
  private val peers = ConcurrentHashMap<String, MutableMap<String, Any?>>()
  private val sessions = ConcurrentHashMap<String, NoiseSession>()
  private var characteristic: BluetoothGattCharacteristic? = null
  private var bluetoothStatus: String = "unknown"

  fun start(nickname: String, meshId: String?) {
    this.nickname = nickname
    this.serviceUuid = meshId?.let { runCatching { UUID.fromString(it) }.getOrNull() } ?: DEFAULT_SERVICE
    identity = identityStore.loadOrCreate()
    bluetoothStatus = currentBluetoothStatus()
    delegate?.onState("starting")
    if (adapter == null) {
      bluetoothStatus = "unsupported"
      delegate?.onState("error")
      return
    }
    if (!adapter.isEnabled) {
      bluetoothStatus = "poweredOff"
      delegate?.onState("error")
      return
    }
    startGattServer()
    startAdvertising()
    startScanning()
    bluetoothStatus = "poweredOn"
    delegate?.onState("scanning")
  }

  fun bluetoothStatus(): String = bluetoothStatus

  private fun currentBluetoothStatus(): String {
    val current = adapter ?: return "unsupported"
    return if (current.isEnabled) "poweredOn" else "poweredOff"
  }

  fun stop() {
    adapter?.bluetoothLeScanner?.stopScan(scanCallback)
    adapter?.bluetoothLeAdvertiser?.stopAdvertising(advertiseCallback)
    connections.values.forEach { it.close() }
    connections.clear()
    gattServer?.close()
    gattServer = null
    peers.clear()
    sessions.clear()
    bluetoothStatus = currentBluetoothStatus()
    delegate?.onState("stopped")
  }

  fun sendBroadcast(content: String, channel: String?) {
    val id = identity ?: return
    val payload = """{"content":${jsonString(content)}${channel?.let { ""","channel":${jsonString(it)}""" } ?: ""}}""".toByteArray()
    val packet = MeshPacket(
      type = BinaryProtocol.TYPE_MESSAGE,
      ttl = 7,
      timestamp = System.currentTimeMillis(),
      senderID = id.peerID,
      payload = payload,
    )
    writeFrame(BinaryProtocol.encode(sign(packet)))
  }

  fun sendPrivate(content: String, peerID: String) {
    val id = identity ?: return
    val session = sessions.getOrPut(peerID) { NoiseSession(NoiseSession.Role.INITIATOR, id.noisePrivate) }
    if (!session.established) {
      val handshake = MeshPacket(
        type = BinaryProtocol.TYPE_HANDSHAKE,
        ttl = 7,
        timestamp = System.currentTimeMillis(),
        senderID = id.peerID,
        recipientID = BinaryProtocol.fromHex(peerID),
        payload = session.writeHandshakeMessage(),
      )
      writeFrame(BinaryProtocol.encode(sign(handshake), compress = false))
      return
    }
    val encrypted = MeshPacket(
      type = BinaryProtocol.TYPE_ENCRYPTED,
      ttl = 7,
      timestamp = System.currentTimeMillis(),
      senderID = id.peerID,
      recipientID = BinaryProtocol.fromHex(peerID),
      payload = session.encrypt(content.toByteArray()),
    )
    writeFrame(BinaryProtocol.encode(sign(encrypted), compress = false))
  }

  fun peers(): List<Map<String, Any?>> = peers.values.toList()

  fun localIdentity(): Map<String, Any?> {
    val id = identity ?: identityStore.loadOrCreate().also { identity = it }
    return mapOf(
      "peerID" to id.peerIDHex,
      "nickname" to nickname,
      "fingerprint" to id.fingerprint,
      "noisePublicKey" to BinaryProtocol.hex(id.noisePublic),
      "signingPublicKey" to BinaryProtocol.hex(id.signingPublic),
    )
  }

  private fun startGattServer() {
    gattServer = bluetoothManager.openGattServer(context, gattCallback)
    val service = BluetoothGattService(serviceUuid, BluetoothGattService.SERVICE_TYPE_PRIMARY)
    val next = BluetoothGattCharacteristic(
      CHARACTERISTIC,
      BluetoothGattCharacteristic.PROPERTY_READ or
        BluetoothGattCharacteristic.PROPERTY_WRITE or
        BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE or
        BluetoothGattCharacteristic.PROPERTY_NOTIFY,
      BluetoothGattCharacteristic.PERMISSION_READ or BluetoothGattCharacteristic.PERMISSION_WRITE
    )
    characteristic = next
    service.addCharacteristic(next)
    gattServer?.addService(service)
  }

  private fun startAdvertising() {
    val settings = AdvertiseSettings.Builder()
      .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
      .setConnectable(true)
      .build()
    val data = AdvertiseData.Builder()
      .addServiceUuid(ParcelUuid(serviceUuid))
      .setIncludeDeviceName(false)
      .build()
    adapter?.bluetoothLeAdvertiser?.startAdvertising(settings, data, advertiseCallback)
  }

  private fun startScanning() {
    val filter = ScanFilter.Builder().setServiceUuid(ParcelUuid(serviceUuid)).build()
    val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
    adapter?.bluetoothLeScanner?.startScan(listOf(filter), settings, scanCallback)
  }

  private fun writeFrame(frame: ByteArray) {
    connections.values.forEach { gatt ->
      val characteristic = gatt.getService(serviceUuid)?.getCharacteristic(CHARACTERISTIC) ?: return@forEach
      characteristic.value = frame
      gatt.writeCharacteristic(characteristic)
    }
  }

  private fun handleFrame(frame: ByteArray) {
    val packet = BinaryProtocol.decode(frame) ?: return
    val peerID = BinaryProtocol.hex(packet.senderID)
    if (peerID == identity?.peerIDHex) return
    when (packet.type) {
      BinaryProtocol.TYPE_ANNOUNCE -> {
        val peer = mutableMapOf<String, Any?>(
          "peerID" to peerID,
          "nickname" to nicknameFromAnnounce(packet.payload),
          "rssi" to null,
        )
        val isNew = peers.put(peerID, peer) == null
        if (isNew) delegate?.onPeerConnected(peer)
      }
      BinaryProtocol.TYPE_MESSAGE -> {
        delegate?.onMessage(
          mapOf(
            "id" to "$peerID-${packet.timestamp}",
            "content" to extractContent(packet.payload),
            "senderPeerID" to peerID,
            "senderNickname" to (peers[peerID]?.get("nickname") ?: peerID),
            "isPrivate" to false,
            "isEncrypted" to false,
            "receivedAt" to System.currentTimeMillis(),
            "timestamp" to packet.timestamp,
            "ttl" to packet.ttl,
            "hops" to (7 - packet.ttl).coerceAtLeast(0),
            "protocolVersion" to packet.version,
          )
        )
      }
      BinaryProtocol.TYPE_HANDSHAKE -> handleHandshake(peerID, packet)
      BinaryProtocol.TYPE_ENCRYPTED -> handleEncrypted(peerID, packet)
    }
  }

  private fun handleHandshake(peerID: String, packet: MeshPacket) {
    val id = identity ?: return
    val session = sessions.getOrPut(peerID) { NoiseSession(NoiseSession.Role.RESPONDER, id.noisePrivate) }
    session.readHandshakeMessage(packet.payload)
    if (!session.established) {
      val reply = MeshPacket(
        type = BinaryProtocol.TYPE_HANDSHAKE,
        ttl = 7,
        timestamp = System.currentTimeMillis(),
        senderID = id.peerID,
        recipientID = packet.senderID,
        payload = session.writeHandshakeMessage(),
      )
      writeFrame(BinaryProtocol.encode(sign(reply), compress = false))
    }
  }

  private fun handleEncrypted(peerID: String, packet: MeshPacket) {
    val session = sessions[peerID] ?: return
    if (!session.established) return
    val content = session.decrypt(packet.payload).toString(Charsets.UTF_8)
    delegate?.onMessage(
      mapOf(
        "id" to "$peerID-${packet.timestamp}",
        "content" to content,
        "senderPeerID" to peerID,
        "senderNickname" to (peers[peerID]?.get("nickname") ?: peerID),
        "isPrivate" to true,
        "isEncrypted" to true,
        "receivedAt" to System.currentTimeMillis(),
        "timestamp" to packet.timestamp,
        "ttl" to packet.ttl,
        "hops" to (7 - packet.ttl).coerceAtLeast(0),
        "protocolVersion" to packet.version,
      )
    )
  }

  private fun sign(packet: MeshPacket): MeshPacket {
    val id = identity ?: return packet
    val unsigned = packet.copy(ttl = 0, signature = null)
    val signer = Ed25519Signer()
    signer.init(true, Ed25519PrivateKeyParameters(id.signingPrivate, 0))
    val bytes = BinaryProtocol.encode(unsigned, compress = false)
    signer.update(bytes, 0, bytes.size)
    return packet.copy(signature = signer.generateSignature())
  }

  private fun announce() {
    val id = identity ?: return
    val nick = nickname.toByteArray()
    val payload = byteArrayOf(0x01, nick.size.toByte()) + nick +
      byteArrayOf(0x02, 0x20) + id.noisePublic +
      byteArrayOf(0x03, 0x20) + id.signingPublic
    val packet = MeshPacket(
      type = BinaryProtocol.TYPE_ANNOUNCE,
      ttl = 3,
      timestamp = System.currentTimeMillis(),
      senderID = id.peerID,
      payload = payload,
    )
    writeFrame(BinaryProtocol.encode(sign(packet), compress = false))
  }

  private val scanCallback = object : ScanCallback() {
    override fun onScanResult(callbackType: Int, result: ScanResult) {
      val device = result.device ?: return
      if (connections.containsKey(device.address)) return
      device.connectGatt(context, false, gattCallback)
    }
  }

  private val advertiseCallback = object : AdvertiseCallback() {}

  private val gattCallback = object : BluetoothGattCallback() {
    override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
      if (newState == BluetoothProfile.STATE_CONNECTED) {
        connections[gatt.device.address] = gatt
        gatt.discoverServices()
        delegate?.onState("connected")
      } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
        connections.remove(gatt.device.address)
        gatt.close()
      }
    }

    override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
      val characteristic = gatt.getService(serviceUuid)?.getCharacteristic(CHARACTERISTIC) ?: return
      gatt.setCharacteristicNotification(characteristic, true)
      announce()
    }

    override fun onCharacteristicChanged(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
      characteristic.value?.let { handleFrame(it) }
    }
  }

  private val gattServerCallback = object : BluetoothGattServerCallback() {
    override fun onCharacteristicWriteRequest(
      device: BluetoothDevice,
      requestId: Int,
      characteristic: BluetoothGattCharacteristic,
      preparedWrite: Boolean,
      responseNeeded: Boolean,
      offset: Int,
      value: ByteArray,
    ) {
      handleFrame(value)
      if (responseNeeded) {
        gattServer?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, value)
      }
    }
  }

  companion object {
    val DEFAULT_SERVICE: UUID = UUID.fromString("F47B5E2D-4A9E-4C5A-9B3F-8E1D2C3A4B5C")
    val CHARACTERISTIC: UUID = UUID.fromString("A1B2C3D4-E5F6-7890-ABCD-EF1234567890")

    private fun jsonString(value: String): String =
      "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\""

    private fun extractContent(payload: ByteArray): String {
      val text = payload.toString(Charsets.UTF_8)
      val marker = "\"content\":\""
      val start = text.indexOf(marker)
      if (start < 0) return text
      val from = start + marker.length
      val end = text.indexOf('"', from)
      return if (end > from) text.substring(from, end) else text
    }

    private fun nicknameFromAnnounce(payload: ByteArray): String {
      if (payload.size < 2 || payload[0] != 0x01.toByte()) return "peer"
      val length = payload[1].toInt() and 0xff
      if (payload.size < 2 + length) return "peer"
      return payload.copyOfRange(2, 2 + length).toString(Charsets.UTF_8)
    }
  }
}
