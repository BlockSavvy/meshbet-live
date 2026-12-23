import Compression
import Foundation

enum CompressionUtil {
  static let threshold = 100

  static func shouldCompress(_ data: Data) -> Bool {
    data.count >= threshold
  }

  static func compress(_ data: Data) -> Data? {
    guard shouldCompress(data) else { return nil }
    return data.withUnsafeBytes { src -> Data? in
      guard let srcPtr = src.bindMemory(to: UInt8.self).baseAddress else { return nil }
      let destCapacity = data.count
      let dest = UnsafeMutablePointer<UInt8>.allocate(capacity: destCapacity)
      defer { dest.deallocate() }
      let written = compression_encode_buffer(dest, destCapacity, srcPtr, data.count, nil, COMPRESSION_ZLIB)
      guard written > 0, written < data.count else { return nil }
      return Data(bytes: dest, count: written)
    }
  }

  static func decompress(_ data: Data, originalSize: Int) -> Data? {
    guard originalSize > 0, !data.isEmpty else { return nil }
    return data.withUnsafeBytes { src -> Data? in
      guard let srcPtr = src.bindMemory(to: UInt8.self).baseAddress else { return nil }
      let destCapacity = originalSize + 1
      let dest = UnsafeMutablePointer<UInt8>.allocate(capacity: destCapacity)
      defer { dest.deallocate() }
      let written = compression_decode_buffer(dest, destCapacity, srcPtr, data.count, nil, COMPRESSION_ZLIB)
      guard written == originalSize else { return nil }
      return Data(bytes: dest, count: written)
    }
  }
}
