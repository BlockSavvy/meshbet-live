import CryptoKit
import Foundation
import Security

struct MeshIdentity {
  let noisePrivateKey: Curve25519.KeyAgreement.PrivateKey
  let signingPrivateKey: Curve25519.Signing.PrivateKey

  var noisePublicKey: Data { noisePrivateKey.publicKey.rawRepresentation }
  var signingPublicKey: Data { signingPrivateKey.publicKey.rawRepresentation }

  var fingerprint: String {
    SHA256.hash(data: noisePublicKey).map { String(format: "%02x", $0) }.joined()
  }

  var peerID: Data {
    Data(SHA256.hash(data: noisePublicKey).prefix(8))
  }

  var peerIDHex: String {
    peerID.map { String(format: "%02x", $0) }.joined()
  }
}

enum IdentityStore {
  private static let service = "expo.modules.meshkit.identity"
  private static let noiseAccount = "noise-static"
  private static let signingAccount = "ed25519-signing"

  static func loadOrCreate() throws -> MeshIdentity {
    if let noise = read(account: noiseAccount),
       let signing = read(account: signingAccount),
       noise.count == 32,
       signing.count == 32 {
      return MeshIdentity(
        noisePrivateKey: try Curve25519.KeyAgreement.PrivateKey(rawRepresentation: noise),
        signingPrivateKey: try Curve25519.Signing.PrivateKey(rawRepresentation: signing)
      )
    }

    let identity = MeshIdentity(
      noisePrivateKey: Curve25519.KeyAgreement.PrivateKey(),
      signingPrivateKey: Curve25519.Signing.PrivateKey()
    )
    try write(identity.noisePrivateKey.rawRepresentation, account: noiseAccount)
    try write(identity.signingPrivateKey.rawRepresentation, account: signingAccount)
    return identity
  }

  static func wipe() {
    delete(account: noiseAccount)
    delete(account: signingAccount)
  }

  private static func write(_ data: Data, account: String) throws {
    delete(account: account)
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
      kSecValueData as String: data,
    ]
    let status = SecItemAdd(query as CFDictionary, nil)
    guard status == errSecSuccess else {
      throw NSError(domain: "MeshKit.IdentityStore", code: Int(status), userInfo: [
        NSLocalizedDescriptionKey: "Unable to persist mesh identity in the Keychain",
      ])
    }
  }

  private static func read(account: String) -> Data? {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
      kSecReturnData as String: true,
      kSecMatchLimit as String: kSecMatchLimitOne,
    ]
    var item: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &item)
    guard status == errSecSuccess else { return nil }
    return item as? Data
  }

  private static func delete(account: String) {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
    ]
    SecItemDelete(query as CFDictionary)
  }
}
