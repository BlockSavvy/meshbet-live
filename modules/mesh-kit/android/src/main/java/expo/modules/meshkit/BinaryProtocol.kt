package expo.modules.meshkit

import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.zip.Deflater
import java.util.zip.Inflater

data class MeshPacket(
  val version: Int = 2,
  val type: Int,
  val ttl: Int,
  val timestamp: Long,
  val senderID: ByteArray,
  val recipientID: ByteArray? = null,
  val route: List<ByteArray> = emptyList(),
  val payload: ByteArray,
  val signature: ByteArray? = null,
)

object BinaryProtocol {
  const val TYPE_ANNOUNCE = 0x01
  const val TYPE_MESSAGE = 0x02
  const val TYPE_LEAVE = 0x03
  const val TYPE_HANDSHAKE = 0x10
  const val TYPE_ENCRYPTED = 0x11
  const val TYPE_FRAGMENT = 0x20

  fun encode(packet: MeshPacket, compress: Boolean = true): ByteArray {
    val version = if (packet.version == 1) 1 else 2
    var payload = packet.payload
    var compressed = false
    var originalSize = 0
    if (compress && payload.size >= 100) {
      val next = zlibCompress(payload)
      if (next != null && next.size < payload.size) {
        originalSize = payload.size
        payload = next
        compressed = true
      }
    }

    val lengthField = if (version == 2) 4 else 2
    val payloadDataSize = payload.size + if (compressed) lengthField else 0
    var flags = 0
    if (packet.recipientID != null) flags = flags or 0x01
    if (packet.signature != null) flags = flags or 0x02
    if (compressed) flags = flags or 0x04
    val route = if (version >= 2) packet.route else emptyList()
    if (route.isNotEmpty()) flags = flags or 0x08

    val headerSize = if (version == 2) 16 else 14
    val routeBytes = if (route.isEmpty()) 0 else 1 + route.size * 8
    val total = headerSize + 8 + (if (packet.recipientID != null) 8 else 0) + routeBytes + payloadDataSize + (if (packet.signature != null) 64 else 0)
    val buffer = ByteBuffer.allocate(total).order(ByteOrder.BIG_ENDIAN)
    buffer.put(version.toByte())
    buffer.put(packet.type.toByte())
    buffer.put(packet.ttl.toByte())
    buffer.putLong(packet.timestamp)
    buffer.put(flags.toByte())
    if (version == 2) buffer.putInt(payloadDataSize) else buffer.putShort(payloadDataSize.toShort())
    buffer.put(padId(packet.senderID))
    packet.recipientID?.let { buffer.put(padId(it)) }
    if (route.isNotEmpty()) {
      buffer.put(route.size.toByte())
      route.forEach { buffer.put(padId(it)) }
    }
    if (compressed) {
      if (version == 2) buffer.putInt(originalSize) else buffer.putShort(originalSize.toShort())
    }
    buffer.put(payload)
    packet.signature?.let { buffer.put(it.copyOf(64)) }
    return buffer.array()
  }

  fun decode(data: ByteArray): MeshPacket? {
    if (data.size < 22) return null
    val version = data[0].toInt() and 0xff
    if (version != 1 && version != 2) return null
    val headerSize = if (version == 2) 16 else 14
    if (data.size < headerSize + 8) return null
    val buffer = ByteBuffer.wrap(data).order(ByteOrder.BIG_ENDIAN)
    buffer.position(1)
    val type = buffer.get().toInt() and 0xff
    val ttl = buffer.get().toInt() and 0xff
    val timestamp = buffer.long
    val flags = buffer.get().toInt() and 0xff
    val payloadLength = if (version == 2) buffer.int else buffer.short.toInt() and 0xffff
    val senderID = ByteArray(8).also { buffer.get(it) }
    val recipientID = if (flags and 0x01 != 0) ByteArray(8).also { buffer.get(it) } else null
    val route = mutableListOf<ByteArray>()
    if (version >= 2 && flags and 0x08 != 0) {
      val count = buffer.get().toInt() and 0xff
      repeat(count) { route.add(ByteArray(8).also { buffer.get(it) }) }
    }
    if (buffer.remaining() < payloadLength) return null
    val payloadBytes = ByteArray(payloadLength).also { buffer.get(it) }
    val payload = if (flags and 0x04 != 0) {
      val lengthField = if (version == 2) 4 else 2
      val sizeBuffer = ByteBuffer.wrap(payloadBytes).order(ByteOrder.BIG_ENDIAN)
      val originalSize = if (version == 2) sizeBuffer.int else sizeBuffer.short.toInt() and 0xffff
      zlibDecompress(payloadBytes.copyOfRange(lengthField, payloadBytes.size), originalSize) ?: return null
    } else {
      payloadBytes
    }
    val signature = if (flags and 0x02 != 0 && buffer.remaining() >= 64) ByteArray(64).also { buffer.get(it) } else null
    return MeshPacket(version, type, ttl, timestamp, senderID, recipientID, route, payload, signature)
  }

  fun padId(id: ByteArray): ByteArray = id.copyOf(8)

  fun hex(data: ByteArray): String = data.joinToString("") { "%02x".format(it) }

  fun fromHex(hex: String): ByteArray {
    val clean = if (hex.length % 2 == 0) hex else "0$hex"
    return ByteArray(clean.length / 2) { i -> clean.substring(i * 2, i * 2 + 2).toInt(16).toByte() }
  }

  private fun zlibCompress(data: ByteArray): ByteArray? {
    val deflater = Deflater()
    deflater.setInput(data)
    deflater.finish()
    val out = ByteArray(data.size)
    val written = deflater.deflate(out)
    deflater.end()
    return if (written > 0) out.copyOf(written) else null
  }

  private fun zlibDecompress(data: ByteArray, originalSize: Int): ByteArray? {
    val inflater = Inflater()
    inflater.setInput(data)
    val out = ByteArray(originalSize)
    val written = inflater.inflate(out)
    inflater.end()
    return if (written == originalSize) out else null
  }
}
