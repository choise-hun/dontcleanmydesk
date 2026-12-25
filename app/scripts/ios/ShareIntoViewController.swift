// expo-sharing 58.0.19의 plugin/template-files/ios/ShareIntoViewController.swift를 고쳤다.
// 바꾼 곳: 공유 한 건을 App Group의 share-inbox/<ID>/에 쓰고 이름 바꾸기로 확정한다. 나머지는 원본과 같다.
/*
The MIT License (MIT)

Copyright (c) 2015-present 650 Industries, Inc. (aka Expo)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import UIKit
import Social
import MobileCoreServices
import UniformTypeIdentifiers
import AVFoundation

private struct Manifest: Encodable {
  struct Payload: Encodable {
    let type: ShareType
    var value: String?
    var file: Int?
    let mimeType: String
    var originalName: String?
  }
  let v = 1
  let payloads: [Payload]
}

class ShareIntoViewController: SLComposeServiceViewController {
  private let id = "\(Int(Date().timeIntervalSince1970 * 1000))-\(UUID().uuidString)"
  private var started = false
  // 첨부는 하나씩 차례로 처리하므로 번호가 겹치지 않는다.
  nonisolated(unsafe) private var fileCount = 0

  // Only the following two properties cause a hard-crash of the share extension, because the failure originates from
  // plugin misconfiguration. Other errors should be handled in the view controller and preferably print a message, because it
  // is not possible for our users to handle them at runtime.
  private var hostAppScheme: String {
    guard let _hostAppScheme = Bundle.main.object(forInfoDictionaryKey: "MainTargetUrlScheme") as? String else {
      fatalError("Expo-sharing has failed to load the app scheme from `Info.plist`. Make sure the `expo-sharing` config plugin is configured correctly.")
    }
    return _hostAppScheme
  }

  nonisolated private var appGroupId: String {
    guard let _appGroupId = Bundle.main.object(forInfoDictionaryKey: "AppGroupId") as? String else {
      fatalError("Expo-sharing has failed to load the app group ID from `Info.plist`. Make sure the `expo-sharing` config plugin is configured correctly.")
    }
    return _appGroupId
  }

  // MARK: - Lifecycle

  override func didSelectPost() {
    // This is called if the standard Apple UI "Post" button is pressed.
    // Since we are redirecting immediately in viewWillAppear, should never be reached,
    // but good to have.
    handleShare()
  }

  override func viewWillAppear(_ animated: Bool) {
    // Immediately start processing when view appears
    handleShare()
    super.viewWillAppear(animated)
  }

  // MARK: - Core Logic

  private func handleShare() {
    if started { return }
    started = true
    guard let items = extensionContext?.inputItems as? [NSExtensionItem] else {
      self.extensionContext?.completeRequest(returningItems: nil)
      return
    }

    Task {
      let saved = await Task.detached(priority: .userInitiated) {
        return await self.receive(items)
      }.value

      if saved {
        openParentApp()
      } else {
        self.extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
      }
    }
  }

  nonisolated private func processInputItems(_ items: [NSExtensionItem]) async -> [Manifest.Payload] {
    var results: [Manifest.Payload] = []

    for item in items {
      guard let attachments = item.attachments else { continue }

      for provider in attachments {
        if let payload = await parseProvider(provider) {
          results.append(payload)
        }
      }
    }

    return results
  }

  // MARK: - 수신함

  nonisolated private var inbox: URL? {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId)?
      .appendingPathComponent("share-inbox", isDirectory: true)
  }

  nonisolated private var draft: URL? { inbox?.appendingPathComponent(".w-" + id, isDirectory: true) }

  // 앱은 `.w-`를 읽지 않는다. 모두 쓴 뒤 이름을 바꿔야 한 건이 된다.
  nonisolated private func receive(_ items: [NSExtensionItem]) async -> Bool {
    guard var inbox, let draft else { return false }
    do {
      try FileManager.default.createDirectory(at: draft, withIntermediateDirectories: true)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try inbox.setResourceValues(values)
      let payloads = await processInputItems(items)
      if payloads.isEmpty { throw CocoaError(.fileNoSuchFile) }
      try JSONEncoder().encode(Manifest(payloads: payloads)).write(to: draft.appendingPathComponent("manifest.json"))
      try FileManager.default.moveItem(at: draft, to: inbox.appendingPathComponent(id, isDirectory: true))
      return true
    } catch {
      try? FileManager.default.removeItem(at: draft)
      return false
    }
  }

  // MARK: - Provider Parsing

  private func parseProvider(_ provider: NSItemProvider) async -> Manifest.Payload? {
    if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) &&
    !provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
      return await handleWebURL(provider)
    }

    if provider.hasItemConformingToTypeIdentifier(UTType.audio.identifier) {
      return await handleFile(provider, type: .audio, utType: .audio)
    }

    if provider.hasItemConformingToTypeIdentifier(UTType.movie.identifier) {
      return await handleFile(provider, type: .video, utType: .movie)
    }

    if provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
      return await handleFile(provider, type: .image, utType: .image)
    }

    if provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) ||
    provider.hasItemConformingToTypeIdentifier(UTType.pdf.identifier) {
      return await handleFile(provider, type: .file, utType: .data)
    }

    if provider.hasItemConformingToTypeIdentifier(UTType.text.identifier) {
      return await handleText(provider)
    }

    return nil
  }

  // MARK: - Handlers

  private func handleText(_ provider: NSItemProvider) async -> Manifest.Payload? {
    return await withCheckedContinuation { continuation in
      provider.loadItem(forTypeIdentifier: UTType.text.identifier, options: nil) { item, _ in
        guard let text = item as? String else {
          continuation.resume(returning: nil)
          return
        }

        let payload = Manifest.Payload(
          type: .text,
          value: text,
          mimeType: "text/plain"
        )
        continuation.resume(returning: payload)
      }
    }
  }

  private func handleWebURL(_ provider: NSItemProvider) async -> Manifest.Payload? {
    return await withCheckedContinuation { continuation in
      provider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { item, _ in
        guard let url = item as? URL else {
          continuation.resume(returning: nil)
          return
        }

        let payload = Manifest.Payload(
          type: .url,
          value: url.absoluteString,
          mimeType: "text/html"
        )
        continuation.resume(returning: payload)
      }
    }
  }

  private func handleFile(_ provider: NSItemProvider, type: ShareType, utType: UTType) async -> Manifest.Payload? {
    return await withCheckedContinuation { continuation in
      let identifier = provider.registeredTypeIdentifiers.first { providerIdentifier in
        UTType(providerIdentifier)?.conforms(to: utType) ?? false
      } ?? utType.identifier

      provider.loadItem(forTypeIdentifier: identifier, options: nil) { item, _ in
        if let url = item as? URL {
          let result = self.copyAndProcessFile(url: url, type: type)
          continuation.resume(returning: result)
          return
        }

        if let data = item as? Data {
          let fileName = UUID().randomFilename(forTypeIdentifier: identifier)
          let result = self.saveDataToAppGroup(
            data: data,
            fileName: fileName,
            type: type,
            mimeType: UTType(identifier)?.preferredMIMEType
          )
          continuation.resume(returning: result)
          return
        }

        if type == .image, let image = item as? UIImage, let data = image.pngData() {
          let fileName = UUID().uuidString + ".png"
          let result = self.saveDataToAppGroup(data: data, fileName: fileName, type: .image, mimeType: "image/png")
          continuation.resume(returning: result)
          return
        }

        continuation.resume(returning: nil)
      }
    }
  }

  // MARK: - File Management

  private func copyAndProcessFile(url: URL, type: ShareType) -> Manifest.Payload? {
    let name = url.lastPathComponent.isEmpty ? UUID().uuidString : url.lastPathComponent
    let mimeType = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType
    return addFile(name, type, mimeType) { try FileManager.default.copyItem(at: url, to: $0) }
  }

  private func saveDataToAppGroup(data: Data, fileName: String, type: ShareType, mimeType: String?) -> Manifest.Payload? {
    return addFile(fileName, type, mimeType) { try data.write(to: $0) }
  }

  // 원래 이름은 manifest에만 적는다. 이름이 같거나 `Library`여도 다른 파일을 건드리지 않는다.
  private func addFile(_ name: String, _ type: ShareType, _ mimeType: String?, write: (URL) throws -> Void) -> Manifest.Payload? {
    guard let draft else { return nil }
    let file = fileCount
    fileCount += 1
    let target = draft.appendingPathComponent(String(file))
    do { try write(target) } catch {
      try? FileManager.default.removeItem(at: target)
      return nil
    }
    return Manifest.Payload(type: type, file: file, mimeType: mimeType ?? "application/octet-stream", originalName: name)
  }

  // MARK: - Open main app

  @MainActor
  func openParentApp() {
    guard let url = URL(string: "\(hostAppScheme)://expo-sharing") else {
      fatalError("The app scheme \(hostAppScheme) is invalid - it is not possible to create a valid deep link URL with it")
    }

    openURL(url)
    self.close()
  }

  // This is a hack that allows us to open the main app target from a share-extension target. Technically this is really
  // discouraged by apple, but I've found that multiple apps exist that use this method and pass the App Store review.
  // We should mention this as a possible future issue in the docs.
  private func openURL(_ url: URL) {
    var responder: UIResponder? = self
    while responder != nil {
      if let application = responder as? UIApplication {
        application.open(url, options: [:], completionHandler: nil)
      }
      responder = responder?.next
    }
  }

  private func close() {
    self.extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
  }
}

private extension UUID {
  func randomFilename(forTypeIdentifier identifier: String) -> String {
    var ext = ""
    if let preferredExtension = UTType(identifier)?.preferredFilenameExtension {
      ext = ".\(preferredExtension)"
    }
    return UUID().uuidString + ext
  }
}
