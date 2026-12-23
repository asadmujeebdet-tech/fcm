// Add your application's package declaration. Call from an IO worker with analytics consent.
// Persist the event time plus payload when enqueuing a retry. Requires INTERNET permission.
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

object BroadcastEvents {
    // Supply an endpoint from trusted app configuration, never from the notification.
    fun post(endpoint: URL, data: Map<String, String>, installationId: String,
             event: String, occurredAtMillis: Long): Int? {
        val label = data["analytics_label"] ?: return null
        val target = data["target_id"] ?: data["analytics_target_id"] ?: return null
        require(endpoint.protocol == "https")
        require(installationId.length in 8..128)
        require(event in setOf("received", "shown", "opened", "dismissed"))
        val date = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        date.timeZone = TimeZone.getTimeZone("UTC")
        val json = JSONObject().put("analytics_label", label).put("target_id", target)
            .put("installation_id", installationId).put("event", event)
            .put("event_timestamp", date.format(Date(occurredAtMillis)))
        val conn = endpoint.openConnection() as HttpsURLConnection
        return try {
            conn.connectTimeout = 8000
            conn.readTimeout = 8000
            conn.instanceFollowRedirects = false
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            conn.outputStream.use { it.write(json.toString().toByteArray(Charsets.UTF_8)) }
            val status = conn.responseCode
            if (status in 200..299) conn.inputStream.close() else conn.errorStream?.close()
            status
        } finally { conn.disconnect() }
    }
}
