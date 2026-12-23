import Foundation

// iOS 15+. Use a trusted HTTPS endpoint from your app's configuration.
// Invoke from an actual notification callback after the user's consent check.
enum BroadcastEvent: String { case received, shown, opened, dismissed }

func reportBroadcastEvent(endpoint: URL, userInfo: [AnyHashable: Any],
                          installationID: UUID, event: BroadcastEvent,
                          occurredAt: Date = Date()) async throws -> Int? {
    guard let label = userInfo["analytics_label"] as? String,
          let target = (userInfo["target_id"] ?? userInfo["analytics_target_id"]) as? String
    else { return nil }
    guard endpoint.scheme == "https" else { throw URLError(.badURL) }
    var request = URLRequest(url: endpoint, timeoutInterval: 10)
    request.httpMethod = "POST"
    request.httpShouldHandleCookies = false
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try JSONEncoder().encode([
        "analytics_label": label, "target_id": target,
        "installation_id": installationID.uuidString, "event": event.rawValue,
        "event_timestamp": ISO8601DateFormatter().string(from: occurredAt)
    ])
    let (_, response) = try await URLSession.shared.data(for: request)
    guard let result = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
    return result.statusCode
}
