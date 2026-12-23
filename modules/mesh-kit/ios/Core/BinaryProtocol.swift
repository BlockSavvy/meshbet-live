import Foundation

enum MessageType: UInt8 {
  case announce = 0x01
  case message = 0x02
  case leave = 0x03
  case courierEnvelope = 0x04
  case noiseHandshake = 0x10
  case noiseEncrypted = 0x11
  case fragment = 0x20
}

struct MeshPacket {
  var version: UInt8 = 2
  var type: UInt8
  var ttl: UInt8
  var timestamp: UInt64
  var senderID: Data
  var recipientID: Data?
  var route: [Data] = []
  var payload: Data
  var signature: Data?
  var isRSR: Bool = false
}

enum BinaryProtocol {
  static let v1HeaderSize = 14
  static let v2HeaderSize = 16
  static let idSize = 8
  static let signatureSize = 64

  struct Flags {
    static let hasRecipient: UInt8 = 0x01
    static let hasSignature: UInt8 = 0x02
    static let isCompressed: UInt8 = 0x04
    static let hasRoute: UInt8 = 0x08
    static let isRSR: UInt8 = 0x10
  }

  static func encode(_ packet: MeshPacket, compress: Bool = true) -> Data? {
    let version: UInt8 = packet.version == 1 ? 1 : 2
    var payload = packet.payload
    var compressed = false
    var originalSize = 0

    if compress, CompressionUtil.shouldCompress(payload), let next = CompressionUtil.compress(payload) {
      originalSize = payload.count
      payload = next
      compressed = true
    }

    let lengthFieldBytes = version == 2 ? 4 : 2
    let payloadDataSize = payload.count + (compressed ? lengthFieldBytes : 0)
    if version == 1 && payloadDataSize > Int(UInt16.max) { return nil }

    var flags: UInt8 = 0
    if packet.recipientID != nil { flags |= Flags.hasRecipient }
    if packet.signature != nil { flags |= Flags.hasSignature }
    if compressed { flags |= Flags.isCompressed }
    let route = version >= 2 ? packet.route : []
    if !route.isEmpty { flags |= Flags.hasRoute }
    if packet.isRSR { flags |= Flags.isRSR }

    var data = Data()
    data.append(version)
    data.append(packet.type)
    data.append(packet.ttl)
    var timestamp = packet.timestamp.bigEndian
    withUnsafeBytes(of: &timestamp) { data.append(contentsOf: $0) }
    data.append(flags)
    if version == 2 {
      var length = UInt32(payloadDataSize).bigEndian
      withUnsafeBytes(of: &length) { data.append(contentsOf: $0) }
    } else {
      var length = UInt16(payloadDataSize).bigEndian
      withUnsafeBytes(of: &length) { data.append(contentsOf: $0) }
    }

    data.append(padID(packet.senderID))
    if let recipientID = packet.recipientID {
      data.append(padID(recipientID))
    }
    if !route.isEmpty {
      data.append(UInt8(route.count))
      for hop in route {
        data.append(padID(hop))
      }
    }
    if compressed {
      if version == 2 {
        var size = UInt32(originalSize).bigEndian
        withUnsafeBytes(of: &size) { data.append(contentsOf: $0) }
      } else {
        var size = UInt16(originalSize).bigEndian
        withUnsafeBytes(of: &size) { data.append(contentsOf: $0) }
      }
    }
    data.append(payload)
    if let signature = packet.signature {
      data.append(signature.prefix(signatureSize))
    }
    return data
  }

  static func decode(_ data: Data) -> MeshPacket? {
    guard data.count >= v1HeaderSize + idSize else { return nil }
    let version = data[0]
    guard version == 1 || version == 2 else { return nil }
    let headerSize = version == 2 ? v2HeaderSize : v1HeaderSize
    guard data.count >= headerSize + idSize else { return nil }

    let type = data[1]
    let ttl = data[2]
    let timestamp = data.subdata(in: 3..<11).withUnsafeBytes { $0.load(as: UInt64.self).bigEndian }
    let flags = data[11]
    let payloadLength: Int
    if version == 2 {
      payloadLength = Int(data.subdata(in: 12..<16).withUnsafeBytes { $0.load(as: UInt32.self).bigEndian })
    } else {
      payloadLength = Int(data.subdata(in: 12..<14).withUnsafeBytes { $0.load(as: UInt16.self).bigEndian })
    }

    var offset = headerSize
    guard offset + idSize <= data.count else { return nil }
    let senderID = data.subdata(in: offset..<(offset + idSize))
    offset += idSize

    var recipientID: Data?
    if flags & Flags.hasRecipient != 0 {
      guard offset + idSize <= data.count else { return nil }
      recipientID = data.subdata(in: offset..<(offset + idSize))
      offset += idSize
    }

    var route: [Data] = []
    if version >= 2 && flags & Flags.hasRoute != 0 {
      guard offset < data.count else { return nil }
      let count = Int(data[offset])
      offset += 1
      for _ in 0..<count {
        guard offset + idSize <= data.count else { return nil }
        route.append(data.subdata(in: offset..<(offset + idSize)))
        offset += idSize
      }
    }

    guard offset + payloadLength <= data.count else { return nil }
    var payload: Data
    if flags & Flags.isCompressed != 0 {
      let lengthFieldBytes = version == 2 ? 4 : 2
      guard payloadLength >= lengthFieldBytes else { return nil }
      let originalSize: Int
      if version == 2 {
        originalSize = Int(data.subdata(in: offset..<(offset + 4)).withUnsafeBytes { $0.load(as: UInt32.self).bigEndian })
      } else {
        originalSize = Int(data.subdata(in: offset..<(offset + 2)).withUnsafeBytes { $0.load(as: UInt16.self).bigEndian })
      }
      let compressed = data.subdata(in: (offset + lengthFieldBytes)..<(offset + payloadLength))
      guard let inflated = CompressionUtil.decompress(compressed, originalSize: originalSize) else { return nil }
      payload = inflated
    } else {
      payload = data.subdata(in: offset..<(offset + payloadLength))
    }
    offset += payloadLength

    var signature: Data?
    if flags & Flags.hasSignature != 0 {
      guard offset + signatureSize <= data.count else { return nil }
      signature = data.subdata(in: offset..<(offset + signatureSize))
      offset += signatureSize
    }

    return MeshPacket(
      version: version,
      type: type,
      ttl: ttl,
      timestamp: timestamp,
      senderID: senderID,
      recipientID: recipientID,
      route: route,
      payload: payload,
      signature: signature,
      isRSR: flags & Flags.isRSR != 0
    )
  }

  static func signingBytes(for packet: MeshPacket) -> Data {
    var unsigned = packet
    unsigned.ttl = 0
    unsigned.signature = nil
    return encode(unsigned, compress: false) ?? Data()
  }

  static func padID(_ id: Data) -> Data {
    var out = Data(id.prefix(idSize))
    if out.count < idSize {
      out.append(Data(repeating: 0, count: idSize - out.count))
    }
    return out
  }

  static func hex(_ data: Data) -> String {
    data.map { String(format: "%02x", $0) }.joined()
  }

  static func dataFromHex(_ hex: String) -> Data? {
    let clean = hex.count % 2 == 0 ? hex : "0" + hex
    var data = Data()
    var index = clean.startIndex
    while index < clean.endIndex {
      let next = clean.index(index, offsetBy: 2)
      guard let byte = UInt8(clean[index..<next], radix: 16) else { return nil }
      data.append(byte)
      index = next
    }
    return data
  }
}
