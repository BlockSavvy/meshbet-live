import ExpoModulesCore

public class MeshKitModule: Module, BluetoothMeshServiceDelegate {
  private var meshService: BluetoothMeshService?

  public func definition() -> ModuleDefinition {
    Name("MeshKit")

    Events("onPeerConnected", "onPeerDisconnected", "onMessageReceived", "onStateChanged")

    AsyncFunction("start") { (nickname: String, meshId: String?) -> Bool in
      if self.meshService == nil {
        self.meshService = BluetoothMeshService()
        self.meshService?.delegate = self
      }
      try self.meshService?.start(nickname: nickname, meshId: meshId)
      return true
    }

    AsyncFunction("stop") { () -> Bool in
      self.meshService?.stop()
      return true
    }

    AsyncFunction("sendBroadcast") { (content: String, channel: String?) -> Bool in
      self.meshService?.sendBroadcast(content, channel: channel)
      return true
    }

    AsyncFunction("sendPrivate") { (content: String, peerID: String) -> Bool in
      self.meshService?.sendPrivate(content, peerID: peerID)
      return true
    }

    AsyncFunction("getPeers") { () -> [[String: Any]] in
      self.meshService?.currentPeers() ?? []
    }

    AsyncFunction("getLocalIdentity") { () -> [String: Any] in
      self.meshService?.localIdentity() ?? [:]
    }

    AsyncFunction("getBluetoothStatus") { () -> String in
      self.meshService?.bluetoothStatus() ?? "unknown"
    }

    AsyncFunction("wipeIdentity") { () -> Bool in
      IdentityStore.wipe()
      return true
    }
  }

  func meshService(_ service: BluetoothMeshService, didChangeState state: String, bluetooth: String) {
    emit("onStateChanged", ["state": state, "bluetooth": bluetooth])
  }

  func meshService(_ service: BluetoothMeshService, didConnect peer: [String: Any]) {
    emit("onPeerConnected", peer)
  }

  func meshService(_ service: BluetoothMeshService, didDisconnect peer: [String: Any]) {
    emit("onPeerDisconnected", peer)
  }

  func meshService(_ service: BluetoothMeshService, didReceive message: [String: Any]) {
    emit("onMessageReceived", message)
  }

  private func emit(_ name: String, _ body: [String: Any]) {
    let payload = Self.jsonSafe(body)
    if Thread.isMainThread {
      sendEvent(name, payload)
    } else {
      DispatchQueue.main.async { [weak self] in
        self?.sendEvent(name, payload)
      }
    }
  }

  /// Drop nils and non-JSON values so Expo event conversion cannot trap.
  private static func jsonSafe(_ body: [String: Any]) -> [String: Any?] {
    var payload: [String: Any?] = [:]
    for (key, value) in body {
      switch value {
      case is NSNull:
        continue
      case let bool as Bool:
        payload[key] = bool
      case let string as String:
        payload[key] = string
      case let int as Int:
        payload[key] = int
      case let double as Double:
        payload[key] = double
      case let number as NSNumber:
        payload[key] = number
      default:
        continue
      }
    }
    return payload
  }
}
