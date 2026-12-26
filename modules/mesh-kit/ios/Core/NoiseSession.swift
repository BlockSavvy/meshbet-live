import CryptoKit
import Foundation

/// Noise XX (Curve25519 / ChaChaPoly / SHA-256) session handshake and transport.
/// Protocol name: Noise_XX_25519_ChaChaPoly_SHA256
final class NoiseSession {
  enum Role { case initiator, responder }

  private let role: Role
  private let staticKey: Curve25519.KeyAgreement.PrivateKey
  private var ephemeral: Curve25519.KeyAgreement.PrivateKey?
  private var remoteEphemeral: Curve25519.KeyAgreement.PublicKey?
  private(set) var remoteStatic: Curve25519.KeyAgreement.PublicKey?

  private var ck: Data
  private var h: Data
  private var k: SymmetricKey?
  private var n: UInt64 = 0

  private var sendKey: SymmetricKey?
  private var recvKey: SymmetricKey?
  private var sendNonce: UInt64 = 0
  private var recvNonce: UInt64 = 0
  private(set) var established = false

  init(role: Role, staticKey: Curve25519.KeyAgreement.PrivateKey) {
    self.role = role
    self.staticKey = staticKey
    let name = Data("Noise_XX_25519_ChaChaPoly_SHA256".utf8)
    self.h = name
    self.ck = name
  }

  func writeHandshakeMessage(payload: Data = Data()) throws -> Data {
    switch (role, ephemeral == nil, remoteEphemeral == nil) {
    case (.initiator, true, true):
      let e = Curve25519.KeyAgreement.PrivateKey()
      ephemeral = e
      mixHash(e.publicKey.rawRepresentation)
      return e.publicKey.rawRepresentation + payload
    case (.responder, true, false):
      guard let remoteEphemeral else { throw NoiseError.invalidState }
      let e = Curve25519.KeyAgreement.PrivateKey()
      ephemeral = e
      var out = Data()
      out.append(e.publicKey.rawRepresentation)
      mixHash(e.publicKey.rawRepresentation)
      try mixKey(dh(e, remoteEphemeral))
      out.append(try encryptAndHash(staticKey.publicKey.rawRepresentation))
      try mixKey(dh(staticKey, remoteEphemeral))
      out.append(try encryptAndHash(payload))
      return out
    case (.initiator, false, false):
      guard let remoteEphemeral else { throw NoiseError.invalidState }
      var out = Data()
      out.append(try encryptAndHash(staticKey.publicKey.rawRepresentation))
      try mixKey(dh(staticKey, remoteEphemeral))
      out.append(try encryptAndHash(payload))
      split()
      return out
    default:
      throw NoiseError.invalidState
    }
  }

  func readHandshakeMessage(_ message: Data) throws -> Data {
    switch (role, remoteEphemeral == nil, remoteStatic == nil) {
    case (.responder, true, true):
      guard message.count >= 32 else { throw NoiseError.truncated }
      let remote = try Curve25519.KeyAgreement.PublicKey(rawRepresentation: message.prefix(32))
      remoteEphemeral = remote
      mixHash(remote.rawRepresentation)
      return Data(message.dropFirst(32))
    case (.initiator, true, true):
      guard message.count >= 32 + 48 else { throw NoiseError.truncated }
      let remoteE = try Curve25519.KeyAgreement.PublicKey(rawRepresentation: message.prefix(32))
      remoteEphemeral = remoteE
      mixHash(remoteE.rawRepresentation)
      guard let ephemeral else { throw NoiseError.invalidState }
      try mixKey(dh(ephemeral, remoteE))
      let encryptedStatic = message.subdata(in: 32..<(32 + 48))
      let remoteS = try Curve25519.KeyAgreement.PublicKey(rawRepresentation: try decryptAndHash(encryptedStatic))
      remoteStatic = remoteS
      try mixKey(dh(ephemeral, remoteS))
      return try decryptAndHash(Data(message.dropFirst(80)))
    case (.responder, false, true):
      guard message.count >= 48 else { throw NoiseError.truncated }
      let remoteS = try Curve25519.KeyAgreement.PublicKey(rawRepresentation: try decryptAndHash(message.prefix(48)))
      remoteStatic = remoteS
      guard let ephemeral else { throw NoiseError.invalidState }
      try mixKey(dh(ephemeral, remoteS))
      let payload = try decryptAndHash(Data(message.dropFirst(48)))
      split()
      return payload
    default:
      throw NoiseError.invalidState
    }
  }

  func encrypt(_ plaintext: Data) throws -> Data {
    guard established, let sendKey else { throw NoiseError.invalidState }
    let sealed = try ChaChaPoly.seal(plaintext, using: sendKey, nonce: try noiseNonce(sendNonce), authenticating: Data())
    sendNonce += 1
    return sealed.ciphertext + sealed.tag
  }

  func decrypt(_ ciphertext: Data) throws -> Data {
    guard established, let recvKey else { throw NoiseError.invalidState }
    guard ciphertext.count >= 16 else { throw NoiseError.truncated }
    let box = try ChaChaPoly.SealedBox(
      nonce: try noiseNonce(recvNonce),
      ciphertext: ciphertext.dropLast(16),
      tag: ciphertext.suffix(16)
    )
    let plain = try ChaChaPoly.open(box, using: recvKey, authenticating: Data())
    recvNonce += 1
    return plain
  }

  private func split() {
    let keys = hkdf(ck: ck, ikm: Data(), count: 2)
    if role == .initiator {
      sendKey = SymmetricKey(data: keys[0])
      recvKey = SymmetricKey(data: keys[1])
    } else {
      recvKey = SymmetricKey(data: keys[0])
      sendKey = SymmetricKey(data: keys[1])
    }
    established = true
    k = nil
    n = 0
  }

  private func mixHash(_ data: Data) {
    h = Data(SHA256.hash(data: h + data))
  }

  private func mixKey(_ ikm: Data) throws {
    let out = hkdf(ck: ck, ikm: ikm, count: 2)
    ck = out[0]
    k = SymmetricKey(data: out[1])
    n = 0
  }

  private func encryptAndHash(_ plaintext: Data) throws -> Data {
    guard let k else {
      mixHash(plaintext)
      return plaintext
    }
    let sealed = try ChaChaPoly.seal(plaintext, using: k, nonce: try noiseNonce(n), authenticating: h)
    n += 1
    let ciphertext = sealed.ciphertext + sealed.tag
    mixHash(ciphertext)
    return ciphertext
  }

  private func decryptAndHash(_ ciphertext: Data) throws -> Data {
    guard let k else {
      mixHash(ciphertext)
      return ciphertext
    }
    guard ciphertext.count >= 16 else { throw NoiseError.truncated }
    let box = try ChaChaPoly.SealedBox(
      nonce: try noiseNonce(n),
      ciphertext: ciphertext.dropLast(16),
      tag: ciphertext.suffix(16)
    )
    let plain = try ChaChaPoly.open(box, using: k, authenticating: h)
    n += 1
    mixHash(ciphertext)
    return plain
  }

  private func dh(_ privateKey: Curve25519.KeyAgreement.PrivateKey, _ publicKey: Curve25519.KeyAgreement.PublicKey) throws -> Data {
    let secret = try privateKey.sharedSecretFromKeyAgreement(with: publicKey)
    return secret.withUnsafeBytes { Data($0) }
  }

  private func noiseNonce(_ counter: UInt64) throws -> ChaChaPoly.Nonce {
    var data = Data(repeating: 0, count: 4)
    var le = counter.littleEndian
    withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
    return try ChaChaPoly.Nonce(data: data)
  }

  private func hkdf(ck: Data, ikm: Data, count: Int) -> [Data] {
    let temp = Data(HMAC<SHA256>.authenticationCode(for: ikm, using: SymmetricKey(data: ck)))
    var outputs: [Data] = []
    var previous = Data()
    for i in 1...count {
      previous = Data(HMAC<SHA256>.authenticationCode(for: previous + Data([UInt8(i)]), using: SymmetricKey(data: temp)))
      outputs.append(previous)
    }
    return outputs
  }
}

enum NoiseError: Error {
  case truncated
  case invalidState
}
