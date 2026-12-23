package expo.modules.meshkit

import org.bouncycastle.crypto.agreement.X25519Agreement
import org.bouncycastle.crypto.digests.SHA256Digest
import org.bouncycastle.crypto.generators.HKDFBytesGenerator
import org.bouncycastle.crypto.macs.HMac
import org.bouncycastle.crypto.modes.ChaCha20Poly1305
import org.bouncycastle.crypto.params.AEADParameters
import org.bouncycastle.crypto.params.HKDFParameters
import org.bouncycastle.crypto.params.KeyParameter
import org.bouncycastle.crypto.params.X25519PrivateKeyParameters
import org.bouncycastle.crypto.params.X25519PublicKeyParameters
import java.security.SecureRandom

/**
 * Noise XX session using X25519 / ChaChaPoly / SHA-256.
 * Handshake bytes match the iOS CryptoKit implementation so mixed meshes can agree on a transport key.
 */
class NoiseSession(
  private val role: Role,
  private val staticPrivate: ByteArray,
) {
  enum class Role { INITIATOR, RESPONDER }

  private val staticKey = X25519PrivateKeyParameters(staticPrivate, 0)
  private var ephemeral: X25519PrivateKeyParameters? = null
  private var remoteEphemeral: X25519PublicKeyParameters? = null
  var remoteStatic: ByteArray? = null
    private set

  private var ck: ByteArray
  private var h: ByteArray
  private var k: ByteArray? = null
  private var n: Long = 0
  private var sendKey: ByteArray? = null
  private var recvKey: ByteArray? = null
  private var sendNonce: Long = 0
  private var recvNonce: Long = 0
  var established: Boolean = false
    private set

  init {
    val name = "Noise_XX_25519_ChaChaPoly_SHA256".toByteArray()
    h = name
    ck = name
  }

  fun writeHandshakeMessage(payload: ByteArray = ByteArray(0)): ByteArray {
    return when {
      role == Role.INITIATOR && ephemeral == null -> {
        val e = X25519PrivateKeyParameters(SecureRandom())
        ephemeral = e
        mixHash(e.generatePublicKey().encoded)
        e.generatePublicKey().encoded + payload
      }
      role == Role.RESPONDER && ephemeral == null && remoteEphemeral != null -> {
        val e = X25519PrivateKeyParameters(SecureRandom())
        ephemeral = e
        val out = mutableListOf<Byte>()
        val ePub = e.generatePublicKey().encoded
        out.addAll(ePub.toList())
        mixHash(ePub)
        mixKey(dh(e, remoteEphemeral!!))
        out.addAll(encryptAndHash(staticKey.generatePublicKey().encoded).toList())
        mixKey(dh(staticKey, remoteEphemeral!!))
        out.addAll(encryptAndHash(payload).toList())
        out.toByteArray()
      }
      role == Role.INITIATOR && ephemeral != null && remoteEphemeral != null -> {
        val out = mutableListOf<Byte>()
        out.addAll(encryptAndHash(staticKey.generatePublicKey().encoded).toList())
        mixKey(dh(staticKey, remoteEphemeral!!))
        out.addAll(encryptAndHash(payload).toList())
        split()
        out.toByteArray()
      }
      else -> throw IllegalStateException("Invalid Noise XX write state")
    }
  }

  fun readHandshakeMessage(message: ByteArray): ByteArray {
    return when {
      role == Role.RESPONDER && remoteEphemeral == null -> {
        require(message.size >= 32)
        remoteEphemeral = X25519PublicKeyParameters(message.copyOfRange(0, 32), 0)
        mixHash(message.copyOfRange(0, 32))
        message.copyOfRange(32, message.size)
      }
      role == Role.INITIATOR && remoteStatic == null -> {
        require(message.size >= 80)
        val remoteE = message.copyOfRange(0, 32)
        remoteEphemeral = X25519PublicKeyParameters(remoteE, 0)
        mixHash(remoteE)
        mixKey(dh(ephemeral!!, remoteEphemeral!!))
        val remoteS = decryptAndHash(message.copyOfRange(32, 80))
        remoteStatic = remoteS
        mixKey(dh(ephemeral!!, X25519PublicKeyParameters(remoteS, 0)))
        decryptAndHash(message.copyOfRange(80, message.size))
      }
      role == Role.RESPONDER && remoteStatic == null -> {
        require(message.size >= 48)
        val remoteS = decryptAndHash(message.copyOfRange(0, 48))
        remoteStatic = remoteS
        mixKey(dh(ephemeral!!, X25519PublicKeyParameters(remoteS, 0)))
        val payload = decryptAndHash(message.copyOfRange(48, message.size))
        split()
        payload
      }
      else -> throw IllegalStateException("Invalid Noise XX read state")
    }
  }

  fun encrypt(plaintext: ByteArray): ByteArray {
    val key = sendKey ?: throw IllegalStateException("Session not established")
    val out = aead(true, key, sendNonce, ByteArray(0), plaintext)
    sendNonce += 1
    return out
  }

  fun decrypt(ciphertext: ByteArray): ByteArray {
    val key = recvKey ?: throw IllegalStateException("Session not established")
    val out = aead(false, key, recvNonce, ByteArray(0), ciphertext)
    recvNonce += 1
    return out
  }

  private fun split() {
    val keys = hkdf(ck, ByteArray(0), 2)
    if (role == Role.INITIATOR) {
      sendKey = keys[0]
      recvKey = keys[1]
    } else {
      recvKey = keys[0]
      sendKey = keys[1]
    }
    established = true
    k = null
    n = 0
  }

  private fun mixHash(data: ByteArray) {
    val digest = SHA256Digest()
    digest.update(h, 0, h.size)
    digest.update(data, 0, data.size)
    h = ByteArray(32).also { digest.doFinal(it, 0) }
  }

  private fun mixKey(ikm: ByteArray) {
    val out = hkdf(ck, ikm, 2)
    ck = out[0]
    k = out[1]
    n = 0
  }

  private fun encryptAndHash(plaintext: ByteArray): ByteArray {
    val key = k ?: run {
      mixHash(plaintext)
      return plaintext
    }
    val ciphertext = aead(true, key, n, h, plaintext)
    n += 1
    mixHash(ciphertext)
    return ciphertext
  }

  private fun decryptAndHash(ciphertext: ByteArray): ByteArray {
    val key = k ?: run {
      mixHash(ciphertext)
      return ciphertext
    }
    val plain = aead(false, key, n, h, ciphertext)
    n += 1
    mixHash(ciphertext)
    return plain
  }

  private fun dh(privateKey: X25519PrivateKeyParameters, publicKey: X25519PublicKeyParameters): ByteArray {
    val agreement = X25519Agreement()
    agreement.init(privateKey)
    val out = ByteArray(32)
    agreement.calculateAgreement(publicKey, out, 0)
    return out
  }

  private fun hkdf(chainingKey: ByteArray, ikm: ByteArray, count: Int): List<ByteArray> {
    val hmac = HMac(SHA256Digest())
    hmac.init(KeyParameter(chainingKey))
    hmac.update(ikm, 0, ikm.size)
    val temp = ByteArray(32).also { hmac.doFinal(it, 0) }
    val outputs = mutableListOf<ByteArray>()
    var previous = ByteArray(0)
    for (i in 1..count) {
      val mac = HMac(SHA256Digest())
      mac.init(KeyParameter(temp))
      mac.update(previous, 0, previous.size)
      mac.update(i.toByte())
      previous = ByteArray(32).also { mac.doFinal(it, 0) }
      outputs.add(previous)
    }
    return outputs
  }

  private fun aead(encrypt: Boolean, key: ByteArray, nonceCounter: Long, ad: ByteArray, input: ByteArray): ByteArray {
    val cipher = ChaCha20Poly1305()
    cipher.init(encrypt, AEADParameters(KeyParameter(key), 128, noiseNonce(nonceCounter), ad))
    val out = ByteArray(cipher.getOutputSize(input.size))
    val written = cipher.processBytes(input, 0, input.size, out, 0)
    val finished = cipher.doFinal(out, written)
    return out.copyOf(written + finished)
  }

  private fun noiseNonce(counter: Long): ByteArray {
    val nonce = ByteArray(12)
    var value = counter
    for (i in 0 until 8) {
      nonce[4 + i] = (value and 0xff).toByte()
      value = value ushr 8
    }
    return nonce
  }
}
