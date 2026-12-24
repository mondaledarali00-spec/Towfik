package com.towfik.youtube.push

import android.content.Context
import android.util.Log
import com.google.firebase.messaging.FirebaseMessaging
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException

/**
 * Registers this device with push-server so the backend can target it.
 *
 * Usage:
 *   - Call PushClient.register(context) on app start (and after login with a userId).
 *   - FirebaseMessagingService.onNewToken() also calls it automatically.
 */
object PushClient {
    private const val TAG = "PushClient"

    // ⚠️ In production do NOT ship the real API key inside the APK — anyone can
    //    extract it. Have the app call YOUR backend with normal app auth, and let
    //    YOUR backend call push-server with the API key. Direct key is fine for
    //    testing / private builds.
    private const val BASE_URL = "https://your-push-server.example.com"
    private const val API_KEY = "REPLACE_WITH_YOUR_API_KEY"

    private val http = OkHttpClient()
    private val JSON_TYPE = "application/json; charset=utf-8".toMediaType()

    /** Fetch the current FCM token and register it with push-server. */
    fun register(context: Context, userId: String? = null, tags: List<String> = emptyList()) {
        FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            if (!task.isSuccessful || task.result.isNullOrEmpty()) {
                Log.w(TAG, "FCM token fetch failed", task.exception)
                return@addOnCompleteListener
            }
            postDevice(task.result!!, userId, tags)
        }
    }

    private fun postDevice(token: String, userId: String?, tags: List<String>) {
        val json = JSONObject().apply {
            put("token", token)
            put("platform", "android")
            if (userId != null) put("user_id", userId)
            put("tags", JSONArray(tags))
        }

        val request = Request.Builder()
            .url("$BASE_URL/api/v1/devices")
            .addHeader("X-API-Key", API_KEY)
            .post(json.toString().toRequestBody(JSON_TYPE))
            .build()

        http.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                Log.w(TAG, "device registration failed: ${e.message}")
            }

            override fun onResponse(call: Call, response: Response) {
                Log.i(TAG, "device registered -> HTTP ${response.code}")
                response.close()
            }
        })
    }

    /** Call on logout so the server stops targeting this device. */
    fun unregister(token: String) {
        val json = JSONObject().put("token", token).toString()
        val request = Request.Builder()
            .url("$BASE_URL/api/v1/devices")
            .addHeader("X-API-Key", API_KEY)
            .delete(json.toRequestBody(JSON_TYPE))
            .build()

        http.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) = Unit
            override fun onResponse(call: Call, response: Response) = response.close()
        })
    }
}
