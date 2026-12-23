import Foundation

enum Fragmenter {
  static let chunkSize = 469

  static func fragment(frame: Data, originalType: UInt8, fragmentID: Data) -> [Data] {
    let total = max(1, Int(ceil(Double(frame.count) / Double(chunkSize))))
    var fragments: [Data] = []
    for index in 0..<total {
      let start = index * chunkSize
      let end = min(frame.count, start + chunkSize)
      var payload = Data()
      payload.append(BinaryProtocol.padID(fragmentID))
      var idx = UInt16(index).bigEndian
      var tot = UInt16(total).bigEndian
      withUnsafeBytes(of: &idx) { payload.append(contentsOf: $0) }
      withUnsafeBytes(of: &tot) { payload.append(contentsOf: $0) }
      payload.append(originalType)
      payload.append(frame.subdata(in: start..<end))
      fragments.append(payload)
    }
    return fragments
  }
}

final class FragmentAssembler {
  private struct Assembly {
    var total: Int
    var parts: [Int: Data]
    var createdAt: Date
  }

  private var assemblies: [String: Assembly] = [:]
  private let timeout: TimeInterval = 30
  private let maxAssemblies = 128

  func push(_ payload: Data) -> Data? {
    prune()
    guard payload.count >= 13 else { return nil }
    let fragmentID = payload.subdata(in: 0..<8)
    let index = Int(payload.subdata(in: 8..<10).withUnsafeBytes { $0.load(as: UInt16.self).bigEndian })
    let total = Int(payload.subdata(in: 10..<12).withUnsafeBytes { $0.load(as: UInt16.self).bigEndian })
    guard total > 0, index < total else { return nil }

    let key = BinaryProtocol.hex(fragmentID)
    var assembly = assemblies[key] ?? Assembly(total: total, parts: [:], createdAt: Date())
    if assemblies[key] == nil && assemblies.count >= maxAssemblies, let oldest = assemblies.keys.first {
      assemblies.removeValue(forKey: oldest)
    }
    assembly.parts[index] = payload.subdata(in: 13..<payload.count)
    assemblies[key] = assembly

    guard assembly.parts.count == assembly.total else { return nil }
    var frame = Data()
    for i in 0..<assembly.total {
      guard let part = assembly.parts[i] else { return nil }
      frame.append(part)
    }
    assemblies.removeValue(forKey: key)
    return frame
  }

  private func prune() {
    let cutoff = Date().addingTimeInterval(-timeout)
    assemblies = assemblies.filter { $0.value.createdAt >= cutoff }
  }
}
