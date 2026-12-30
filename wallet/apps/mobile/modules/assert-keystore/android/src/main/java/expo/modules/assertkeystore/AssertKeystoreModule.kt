package expo.modules.assertkeystore

import android.app.KeyguardManager
import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.security.InvalidAlgorithmParameterException
import java.security.KeyStore
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.coroutines.suspendCoroutine

class KeystoreException(code: String, message: String) : CodedException(code, message, null)

private const val PREFS = "assert_keystore"
private const val KEYSTORE = "AndroidKeyStore"
private const val TRANSFORMATION = "AES/GCM/NoPadding"

/**
 * One secret per alias. The secret is encrypted with an AES-256-GCM Android Keystore key; the IV
 * and ciphertext live in app-private SharedPreferences. A `protected` key needs a user check for
 * every use (biometric or device credential on API 30+, strong biometric below that), passed
 * through BiometricPrompt as a CryptoObject, so the Keystore itself enforces it.
 */
class AssertKeystoreModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw KeystoreException("unavailable", "No React context")

  override fun definition() = ModuleDefinition {
    Name("AssertKeystore")

    AsyncFunction("recoveryDirectory") { context.noBackupFilesDir.absolutePath }

    AsyncFunction("capability") { capability() }

    AsyncFunction("putSecret") Coroutine { alias: String, hex: String, level: String, prompt: String ->
      deleteSecret(alias)
      val protected = level == "protected"
      val key = generateKey(alias, protected)
      val cipher = Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.ENCRYPT_MODE, key) }
      val ready = if (protected) authenticate(cipher, prompt) else cipher
      val ct = ready.doFinal(hex.toByteArray(Charsets.UTF_8))
      // commit(), not apply(): the JS side writes its sentinel right after this resolves, and a
      // KEK lost to a process death in between would make a new wallet unreadable.
      val saved = prefs().edit()
        .putString(alias, b64(ready.iv) + ":" + b64(ct))
        .putString("$alias.level", level)
        .commit()
      if (!saved) throw KeystoreException("unavailable", "Could not save the secret")
    }

    AsyncFunction("getSecret") Coroutine { alias: String, prompt: String ->
      val stored = prefs().getString(alias, null) ?: return@Coroutine null
      val protected = prefs().getString("$alias.level", null) == "protected"
      val parts = stored.split(":")
      if (parts.size != 2) throw KeystoreException("invalidated", "Stored secret is malformed")
      val key = loadKey(alias) ?: throw KeystoreException("invalidated", "Keystore key is gone")
      val cipher = Cipher.getInstance(TRANSFORMATION)
      try {
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, unb64(parts[0])))
      } catch (e: KeyPermanentlyInvalidatedException) {
        throw KeystoreException("invalidated", "Keystore key was invalidated")
      } catch (e: IllegalArgumentException) {
        throw KeystoreException("invalidated", "Stored secret is malformed")
      } catch (e: InvalidAlgorithmParameterException) {
        throw KeystoreException("invalidated", "Stored secret is malformed")
      }
      val ready = if (protected) authenticate(cipher, prompt) else cipher
      try {
        String(ready.doFinal(unb64(parts[1])), Charsets.UTF_8)
      } catch (e: AEADBadTagException) {
        // A corrupt ciphertext fails the same way every time: report it as lost, so the app offers
        // recovery options.
        throw KeystoreException("invalidated", "Stored secret does not decrypt")
      } catch (e: IllegalArgumentException) {
        throw KeystoreException("invalidated", "Stored secret is malformed")
      }
    }

    AsyncFunction("deleteSecret") { alias: String -> deleteSecret(alias) }
  }

  private fun capability(): String {
    val keyguard = context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
    if (!keyguard.isDeviceSecure) return "none"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) return "protected"
    return when (BiometricManager.from(context).canAuthenticate(BIOMETRIC_STRONG)) {
      BiometricManager.BIOMETRIC_SUCCESS -> "protected"
      BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED,
      BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "degraded"
      else -> throw KeystoreException("unavailable", "Device authentication is temporarily unavailable")
    }
  }

  private fun prefs() = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun keyAlias(alias: String) = "assert-keystore.$alias"

  private fun keyStore() = KeyStore.getInstance(KEYSTORE).apply { load(null) }

  private fun loadKey(alias: String): SecretKey? = keyStore().getKey(keyAlias(alias), null) as SecretKey?

  private fun deleteSecret(alias: String) {
    val ks = keyStore()
    if (ks.containsAlias(keyAlias(alias))) ks.deleteEntry(keyAlias(alias))
    check(!ks.containsAlias(keyAlias(alias))) { "Could not remove wallet key." }
    check(prefs().edit().remove(alias).remove("$alias.level").commit()) { "Could not remove protected wallet data." }
  }

  private fun generateKey(alias: String, protected: Boolean): SecretKey {
    val spec = KeyGenParameterSpec.Builder(keyAlias(alias), KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
    if (protected) {
      spec.setUserAuthenticationRequired(true)
      // Keys that accept biometrics are invalidated by a new enrolment by default; the user
      // adding a fingerprint must not lock them out of their wallet.
      spec.setInvalidatedByBiometricEnrollment(false)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        // Every use needs a fresh check; biometric or the device PIN/pattern/password.
        spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL)
      }
      // API 24-29: biometric-only per-use keys (the default when no parameters are set).
    }
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE).run {
      init(spec.build())
      generateKey()
    }
  }

  private suspend fun authenticate(cipher: Cipher, prompt: String): Cipher = withContext(Dispatchers.Main) {
    val activity = appContext.currentActivity as? FragmentActivity
      ?: throw KeystoreException("unavailable", "No activity to show the prompt")
    val info = BiometricPrompt.PromptInfo.Builder().setTitle(prompt)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      info.setAllowedAuthenticators(BIOMETRIC_STRONG or DEVICE_CREDENTIAL)
    } else {
      info.setAllowedAuthenticators(BIOMETRIC_STRONG).setNegativeButtonText(activity.getString(android.R.string.cancel))
    }
    suspendCoroutine { cont ->
      BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
          val c = result.cryptoObject?.cipher
          if (c == null) cont.resumeWithException(KeystoreException("unavailable", "No cipher after authentication"))
          else cont.resume(c)
        }

        override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
          val code = when (errorCode) {
            BiometricPrompt.ERROR_LOCKOUT, BiometricPrompt.ERROR_LOCKOUT_PERMANENT -> "lockout"
            BiometricPrompt.ERROR_USER_CANCELED, BiometricPrompt.ERROR_NEGATIVE_BUTTON, BiometricPrompt.ERROR_CANCELED -> "cancelled"
            // No check this key accepts can run (API 24-29 keys are fingerprint-only): not a lost
            // key, but nothing a retry fixes either. The app offers recovery help. HW_UNAVAILABLE
            // is transient (Android says retry), so it stays `unavailable` and Home offers Try again.
            BiometricPrompt.ERROR_NO_BIOMETRICS, BiometricPrompt.ERROR_HW_NOT_PRESENT,
            BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL -> "nocheck"
            else -> "unavailable"
          }
          cont.resumeWithException(KeystoreException(code, errString.toString()))
        }
      }).authenticate(info.build(), BiometricPrompt.CryptoObject(cipher))
    }
  }

  private fun b64(bytes: ByteArray) = Base64.encodeToString(bytes, Base64.NO_WRAP)

  private fun unb64(s: String) = Base64.decode(s, Base64.NO_WRAP)
}
