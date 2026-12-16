package expo.modules.sociallogin

import android.app.Activity
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.facebook.CallbackManager
import com.facebook.FacebookCallback
import com.facebook.FacebookException
import com.facebook.FacebookSdk
import com.facebook.login.LoginBehavior
import com.facebook.login.LoginConfiguration
import com.facebook.login.LoginManager
import com.facebook.login.LoginResult
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// The codes are read in src/features/auth/nativeSignIn.ts.
private class CancelledException :
  CodedException("ERR_SOCIAL_LOGIN_CANCELLED", "Sign in was cancelled", null)

private class UnavailableException(reason: String, cause: Throwable? = null) :
  CodedException("ERR_SOCIAL_LOGIN_UNAVAILABLE", reason, cause)

private const val FACEBOOK_APP = "com.facebook.katana"

class SocialLoginModule : Module() {
  private val facebookCallbacks by lazy { CallbackManager.Factory.create() }
  private var facebookPending: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("SocialLogin")

    AsyncFunction("signInWithGoogle") Coroutine { webClientId: String, hashedNonce: String ->
      googleIdToken(activity(), webClientId, hashedNonce)
    }

    AsyncFunction("signInWithFacebook") { appId: String, clientToken: String, promise: Promise ->
      startFacebook(activity(), appId, clientToken, promise)
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { _, payload ->
      if (facebookPending != null) {
        facebookCallbacks.onActivityResult(payload.requestCode, payload.resultCode, payload.data)
      }
    }
  }

  private fun activity(): Activity =
    appContext.currentActivity ?: throw UnavailableException("No activity on screen")

  private suspend fun googleIdToken(activity: Activity, webClientId: String, hashedNonce: String): String {
    val option = GetSignInWithGoogleOption.Builder(webClientId).setNonce(hashedNonce).build()
    val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
    val credential = try {
      CredentialManager.create(activity).getCredential(activity, request).credential
    } catch (e: GetCredentialCancellationException) {
      // Google also answers "cancelled" when the app's signing key isn't
      // registered in its console ("[16] Account reauth failed").
      if (e.message?.contains("reauth", ignoreCase = true) == true) {
        throw UnavailableException(e.message ?: e.type, e)
      }
      throw CancelledException()
    } catch (e: GetCredentialException) {
      throw UnavailableException("${e.type}: ${e.message}", e)
    }
    if (credential !is CustomCredential || credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
      throw UnavailableException("Unexpected credential: ${credential.type}")
    }
    return try {
      GoogleIdTokenCredential.createFrom(credential.data).idToken
    } catch (e: Exception) {
      throw UnavailableException("Unreadable Google credential", e)
    }
  }

  private fun startFacebook(activity: Activity, appId: String, clientToken: String, promise: Promise) {
    if (runCatching { activity.packageManager.getPackageInfo(FACEBOOK_APP, 0) }.isFailure) {
      throw UnavailableException("The Facebook app isn't installed")
    }
    // A sign-in that never reported back must not block the next one.
    facebookPending?.reject(CancelledException())
    facebookPending = promise
    try {
      FacebookSdk.setApplicationId(appId)
      FacebookSdk.setClientToken(clientToken)
      @Suppress("DEPRECATION")
      FacebookSdk.sdkInitialize(activity.applicationContext)
      FacebookSdk.setAutoLogAppEventsEnabled(false)
      FacebookSdk.setAdvertiserIDCollectionEnabled(false)

      val manager = LoginManager.getInstance()
      manager.logOut() // Supabase keeps the session; never reuse an earlier Facebook user
      manager.setLoginBehavior(LoginBehavior.NATIVE_ONLY)
      manager.registerCallback(facebookCallbacks, object : FacebookCallback<LoginResult> {
        override fun onSuccess(result: LoginResult) {
          val idToken = result.authenticationToken?.token
          manager.logOut()
          if (idToken != null) settleFacebook { it.resolve(idToken) }
          else settleFacebook { it.reject(UnavailableException("Facebook gave no ID token")) }
        }

        override fun onCancel() = settleFacebook { it.reject(CancelledException()) }

        override fun onError(error: FacebookException) =
          settleFacebook { it.reject(UnavailableException(error.message ?: "Facebook sign in failed", error)) }
      })
      manager.logIn(activity, LoginConfiguration(listOf("email", "public_profile")))
    } catch (e: Exception) {
      settleFacebook { it.reject(UnavailableException("Facebook sign in couldn't start", e)) }
    }
  }

  private fun settleFacebook(finish: (Promise) -> Unit) {
    val promise = facebookPending ?: return
    facebookPending = null
    finish(promise)
  }
}
