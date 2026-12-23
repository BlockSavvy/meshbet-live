package expo.modules.meshkit

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.bouncycastle.crypto.params.Ed25519PrivateKeyParameters
import org.bouncycastle.crypto.params.X25519PrivateKeyParameters
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class MeshIdentity(
  val noisePrivate: ByteArray,
  val noisePublic: ByteArray,
  val signingPrivate: ByteArray,
  val signingPublic: ByteArray,
) {
  val fingerprint: String
    get() = sha256(noisePublic).joinToString("") { "%02x".format(it) }

  val peerID: ByteArray
    get() = sha256(noisePublic).copyOf(8)

  val peerIDHex: String
    get() = peerID.joinToString("") { "%02x".format(it) }
}

/**
 * Identity keys are generated in software (X25519 + Ed25519) and wrapped by an
 * AES-GCM key that never leaves Android Keystore. Plain SharedPreferences is not used.
 */
class IdentityStore(private val context: Context) {
  private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun loadOrCreate(): MeshIdentity {
    val wrappedNoise = prefs.getString(KEY_NOISE, null)
    val wrappedSigning = prefs.getString(KEY_SIGNING, null)
    if (wrappedNoise != null && wrappedSigning != null) {
      val noisePrivate = unwrap(wrappedNoise)
      val signingPrivate = unwrap(wrappedSigning)
      return identityFromPrivate(noisePrivate, signingPrivate)
    }

    val random = SecureRandom()
    val noise = X25519PrivateKeyParameters(random)
    val signing = Ed25519PrivateKeyParameters(random)
    prefs.edit()
      .putString(KEY_NOISE, wrap(noise.encoded))
      .putString(KEY_SIGNING, wrap(signing.encoded))
      .apply()
    return identityFromPrivate(noise.encoded, signing.encoded)
  }

  fun wipe() {
    prefs.edit().clear().apply()
  }

  private fun identityFromPrivate(noisePrivate: ByteArray, signingPrivate: ByteArray): MeshIdentity {
    val noise = X25519PrivateKeyParameters(noisePrivate, 0)
    val signing = Ed25519PrivateKeyParameters(signingPrivate, 0)
    return MeshIdentity(
      noisePrivate = noisePrivate,
      noisePublic = noise.generatePublicKey().encoded,
      signingPrivate = signingPrivate,
      signingPublic = signing.generatePublicKey().encoded,
    )
  }

  private fun wrap(plain: ByteArray): String {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, getOrCreateWrapKey())
    val iv = cipher.iv
    val ciphertext = cipher.doFinal(plain)
    return Base64.encodeToString(iv + ciphertext, Base64.NO_WRAP)
  }

  private fun unwrap(blob: String): ByteArray {
    val raw = Base64.decode(blob, Base64.NO_WRAP)
    val iv = raw.copyOfRange(0, 12)
    val ciphertext = raw.copyOfRange(12, raw.size)
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, getOrCreateWrapKey(), GCMParameterSpec(128, iv))
    return cipher.doFinal(ciphertext)
  }

  private fun getOrCreateWrapKey(): SecretKey {
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (keyStore.getKey(WRAP_ALIAS, null) as? SecretKey)?.let { return it }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    generator.init(
      KeyGenParameterSpec.Builder(
        WRAP_ALIAS,
        KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
      )
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build()
    )
    return generator.generateKey()
  }

  companion object {
    private const val PREFS = "meshkit_identity_wrapped"
    private const val KEY_NOISE = "noise"
    private const val KEY_SIGNING = "signing"
    private const val WRAP_ALIAS = "meshkit_identity_wrap"

    fun sha256(data: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(data)
  }
}
