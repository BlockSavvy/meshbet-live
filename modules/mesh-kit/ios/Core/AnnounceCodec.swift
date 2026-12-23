import Foundation

struct AnnouncePayload {
  var nickname: String
  var noisePublicKey: Data
  var signingPublicKey: Data
}

enum AnnounceCodec {
  static func encode(_ payload: AnnouncePayload) -> Data {
    var data = Data()
    let nick = Data(payload.nickname.utf8.prefix(32))
    data.append(0x01)
    data.append(UInt8(nick.count))
    data.append(nick)
    data.append(0x02)
    data.append(0x20)
    data.append(payload.noisePublicKey.prefix(32))
    data.append(0x03)
    data.append(0x20)
    data.append(payload.signingPublicKey.prefix(32))
    return data
  }

  static func decode(_ data: Data) -> AnnouncePayload? {
    var offset = 0
    var nickname = ""
    var noise = Data()
    var signing = Data()
    while offset + 2 <= data.count {
      let type = data[offset]
      let length = Int(data[offset + 1])
      offset += 2
      guard offset + length <= data.count else { return nil }
      let value = data.subdata(in: offset..<(offset + length))
      offset += length
      switch type {
      case 0x01:
        nickname = String(data: value, encoding: .utf8) ?? ""
      case 0x02:
        noise = value
      case 0x03:
        signing = value
      default:
        break
      }
    }
    guard !nickname.isEmpty, noise.count == 32, signing.count == 32 else { return nil }
    return AnnouncePayload(nickname: nickname, noisePublicKey: noise, signingPublicKey: signing)
  }
}
