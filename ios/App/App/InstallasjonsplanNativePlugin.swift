import Foundation
import UIKit
import UniformTypeIdentifiers
import Capacitor

/// Native iOS bridge for Installasjonsplan:
/// - Save exported files (PDF, PNG, CSV, HTML, DXF, .installasjonsplan.json) via iOS Files picker
/// - Connect a persistent local / iCloud Drive / OneDrive project folder using security-scoped bookmarks
/// - Read, write, list, and conflict-check project files safely with NSFileCoordinator
@objc(InstallasjonsplanNativePlugin)
public class InstallasjonsplanNativePlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "InstallasjonsplanNativePlugin"
    public let jsName = "InstallasjonsplanNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "saveBase64File", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getConnectedFolderInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pickFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disconnectFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listProjectFiles", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getFileInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readProjectFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeProjectFile", returnType: CAPPluginReturnPromise)
    ]

    private static let bookmarkKey = "installasjonsplan_folder_bookmark_v1"
    private static let folderNameKey = "installasjonsplan_folder_name_v1"

    private enum PickerMode {
        case exportFile
        case pickFolder
    }

    private var pendingCall: CAPPluginCall?
    private var pendingMode: PickerMode?
    private var pendingTempDir: URL?

    // MARK: - Save Exported File (PDF, PNG, JSON, CSV, HTML, DXF)

    @objc func saveBase64File(_ call: CAPPluginCall) {
        guard let rawBase64 = call.getString("base64Data"), !rawBase64.isEmpty else {
            call.resolve(["ok": false, "error": "Mangler fildata for lagring."])
            return
        }
        let rawName = call.getString("fileName") ?? "installasjonsplan-fil"
        let safeName = sanitizeFileName(rawName)

        let cleaned = rawBase64
            .replacingOccurrences(of: "\n", with: "")
            .replacingOccurrences(of: "\r", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        guard let fileData = Data(base64Encoded: cleaned, options: .ignoreUnknownCharacters) else {
            call.resolve(["ok": false, "error": "Ugyldig base64-innhold for eksportfil."])
            return
        }

        let tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("installasjonsplan-export-\(UUID().uuidString)", isDirectory: true)
        let tempFileURL = tempDir.appendingPathComponent(safeName)

        do {
            try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
            try fileData.write(to: tempFileURL, options: .atomic)
        } catch {
            try? FileManager.default.removeItem(at: tempDir)
            call.resolve(["ok": false, "error": "Kunne ikke klargjøre fil for lagring: \(error.localizedDescription)"])
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                try? FileManager.default.removeItem(at: tempDir)
                return
            }
            guard let presenter = self.topPresenter() else {
                try? FileManager.default.removeItem(at: tempDir)
                call.resolve(["ok": false, "error": "Kunne ikke åpne fildialog på skjermen."])
                return
            }

            self.cancelPendingIfNeeded()
            self.pendingCall = call
            self.pendingMode = .exportFile
            self.pendingTempDir = tempDir

            let picker = UIDocumentPickerViewController(forExporting: [tempFileURL], asCopy: true)
            picker.delegate = self
            picker.modalPresentationStyle = .formSheet
            presenter.present(picker, animated: true)
        }
    }

    // MARK: - Local Project Folder Connection (Files / iCloud Drive / OneDrive)

    @objc func getConnectedFolderInfo(_ call: CAPPluginCall) {
        guard let bookmarkData = UserDefaults.standard.data(forKey: Self.bookmarkKey) else {
            call.resolve(["connected": false])
            return
        }

        var isStale = false
        do {
            let url = try URL(
                resolvingBookmarkData: bookmarkData,
                options: [],
                relativeTo: nil,
                bookmarkDataIsStale: &isStale
            )
            let accessing = url.startAccessingSecurityScopedResource()
            defer {
                if accessing { url.stopAccessingSecurityScopedResource() }
            }
            if isStale, let refreshed = try? url.bookmarkData(
                options: .minimalBookmark,
                includingResourceValuesForKeys: nil,
                relativeTo: nil
            ) {
                UserDefaults.standard.set(refreshed, forKey: Self.bookmarkKey)
            }
            let storedName = UserDefaults.standard.string(forKey: Self.folderNameKey)
            let name = (storedName?.isEmpty == false ? storedName : nil) ?? url.lastPathComponent
            call.resolve([
                "connected": true,
                "folderName": name
            ])
        } catch {
            call.resolve(["connected": false])
        }
    }

    @objc func pickFolder(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            guard let presenter = self.topPresenter() else {
                call.resolve(["ok": false, "error": "Kunne ikke åpne mappevelger."])
                return
            }

            self.cancelPendingIfNeeded()
            self.pendingCall = call
            self.pendingMode = .pickFolder

            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder], asCopy: false)
            picker.delegate = self
            picker.allowsMultipleSelection = false
            picker.modalPresentationStyle = .formSheet
            presenter.present(picker, animated: true)
        }
    }

    @objc func disconnectFolder(_ call: CAPPluginCall) {
        UserDefaults.standard.removeObject(forKey: Self.bookmarkKey)
        UserDefaults.standard.removeObject(forKey: Self.folderNameKey)
        call.resolve(["ok": true])
    }

    @objc func listProjectFiles(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            do {
                let files: [[String: Any]] = try self.withConnectedFolder { folderURL in
                    let keys: [URLResourceKey] = [
                        .isRegularFileKey,
                        .fileSizeKey,
                        .contentModificationDateKey
                    ]
                    let items = try FileManager.default.contentsOfDirectory(
                        at: folderURL,
                        includingPropertiesForKeys: keys,
                        options: [.skipsHiddenFiles]
                    )

                    var results: [[String: Any]] = []
                    for item in items {
                        let name = item.lastPathComponent
                        guard name.lowercased().hasSuffix(".json") else { continue }
                        let values = try? item.resourceValues(forKeys: Set(keys))
                        if values?.isRegularFile == false { continue }
                        let size = values?.fileSize ?? 0
                        let mtimeMs = Self.dateToEpochMs(values?.contentModificationDate)
                        results.append([
                            "name": name,
                            "size": size,
                            "lastModified": mtimeMs
                        ])
                    }
                    return results
                }
                call.resolve(["ok": true, "files": files])
            } catch {
                call.resolve(["ok": false, "files": [], "error": error.localizedDescription])
            }
        }
    }

    @objc func getFileInfo(_ call: CAPPluginCall) {
        guard let rawName = call.getString("fileName"), !rawName.isEmpty else {
            call.resolve(["ok": false, "exists": false, "error": "Mangler filnavn."])
            return
        }
        let safeName = sanitizeFileName(rawName)

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            do {
                let info: [String: Any] = try self.withConnectedFolder { folderURL in
                    let targetURL = folderURL.appendingPathComponent(safeName)
                    guard FileManager.default.fileExists(atPath: targetURL.path) else {
                        return ["ok": true, "exists": false]
                    }
                    let attrs = try? FileManager.default.attributesOfItem(atPath: targetURL.path)
                    let modDate = attrs?[.modificationDate] as? Date
                    let size = (attrs?[.size] as? NSNumber)?.intValue ?? 0
                    return [
                        "ok": true,
                        "exists": true,
                        "lastModified": Self.dateToEpochMs(modDate),
                        "size": size
                    ]
                }
                call.resolve(info)
            } catch {
                call.resolve(["ok": false, "exists": false, "error": error.localizedDescription])
            }
        }
    }

    @objc func readProjectFile(_ call: CAPPluginCall) {
        guard let rawName = call.getString("fileName"), !rawName.isEmpty else {
            call.resolve(["ok": false, "error": "Mangler filnavn."])
            return
        }
        let safeName = sanitizeFileName(rawName)

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            do {
                let result: [String: Any] = try self.withConnectedFolder { folderURL in
                    let fileURL = folderURL.appendingPathComponent(safeName)
                    var coordError: NSError?
                    var readData: Data?
                    var innerError: Error?
                    var modDate: Date?

                    let coordinator = NSFileCoordinator(filePresenter: nil)
                    coordinator.coordinate(readingItemAt: fileURL, options: [], error: &coordError) { coordinatedURL in
                        do {
                            readData = try Data(contentsOf: coordinatedURL)
                            let attrs = try? FileManager.default.attributesOfItem(atPath: coordinatedURL.path)
                            modDate = attrs?[.modificationDate] as? Date
                        } catch {
                            innerError = error
                        }
                    }

                    if let coordError = coordError { throw coordError }
                    if let innerError = innerError { throw innerError }
                    guard let data = readData else {
                        throw NSError(
                            domain: "InstallasjonsplanNative",
                            code: 404,
                            userInfo: [NSLocalizedDescriptionKey: "Kunne ikke lese prosjektfilen."]
                        )
                    }
                    return [
                        "ok": true,
                        "base64": data.base64EncodedString(),
                        "lastModified": Self.dateToEpochMs(modDate)
                    ]
                }
                call.resolve(result)
            } catch {
                call.resolve(["ok": false, "error": error.localizedDescription])
            }
        }
    }

    @objc func writeProjectFile(_ call: CAPPluginCall) {
        guard let rawName = call.getString("fileName"), !rawName.isEmpty else {
            call.resolve(["ok": false, "error": "Mangler filnavn."])
            return
        }
        guard let rawBase64 = call.getString("base64Content") else {
            call.resolve(["ok": false, "error": "Mangler filinnhold."])
            return
        }
        let safeName = sanitizeFileName(rawName)
        guard let data = Data(base64Encoded: rawBase64, options: .ignoreUnknownCharacters) else {
            call.resolve(["ok": false, "error": "Ugyldig base64-innhold."])
            return
        }

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            do {
                let result: [String: Any] = try self.withConnectedFolder { folderURL in
                    let fileURL = folderURL.appendingPathComponent(safeName)
                    var coordError: NSError?
                    var innerError: Error?
                    var modDate: Date?

                    let coordinator = NSFileCoordinator(filePresenter: nil)
                    coordinator.coordinate(writingItemAt: fileURL, options: .forReplacing, error: &coordError) { coordinatedURL in
                        do {
                            try data.write(to: coordinatedURL, options: .atomic)
                            let attrs = try? FileManager.default.attributesOfItem(atPath: coordinatedURL.path)
                            modDate = attrs?[.modificationDate] as? Date
                        } catch {
                            innerError = error
                        }
                    }

                    if let coordError = coordError { throw coordError }
                    if let innerError = innerError { throw innerError }

                    return [
                        "ok": true,
                        "fileName": safeName,
                        "lastModified": Self.dateToEpochMs(modDate ?? Date())
                    ]
                }
                call.resolve(result)
            } catch {
                call.resolve(["ok": false, "error": error.localizedDescription])
            }
        }
    }

    // MARK: - UIDocumentPickerDelegate

    @objc public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        let call = pendingCall
        let mode = pendingMode
        cleanupTempDir()
        pendingCall = nil
        pendingMode = nil

        guard let call = call, let mode = mode else { return }

        switch mode {
        case .exportFile:
            call.resolve(["ok": true])

        case .pickFolder:
            guard let folderURL = urls.first else {
                call.resolve(["ok": false, "cancelled": true])
                return
            }
            let accessing = folderURL.startAccessingSecurityScopedResource()
            defer {
                if accessing { folderURL.stopAccessingSecurityScopedResource() }
            }
            do {
                let bookmarkData = try folderURL.bookmarkData(
                    options: .minimalBookmark,
                    includingResourceValuesForKeys: nil,
                    relativeTo: nil
                )
                let folderName = folderURL.lastPathComponent
                UserDefaults.standard.set(bookmarkData, forKey: Self.bookmarkKey)
                UserDefaults.standard.set(folderName, forKey: Self.folderNameKey)
                call.resolve([
                    "ok": true,
                    "folderName": folderName
                ])
            } catch {
                call.resolve([
                    "ok": false,
                    "error": "Kunne ikke lagre tilgang til valgt mappe: \(error.localizedDescription)"
                ])
            }
        }
    }

    @objc public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        let call = pendingCall
        cleanupTempDir()
        pendingCall = nil
        pendingMode = nil
        call?.resolve(["ok": false, "cancelled": true])
    }

    // MARK: - Internal Helpers

    private func withConnectedFolder<T>(_ body: (URL) throws -> T) throws -> T {
        guard let bookmarkData = UserDefaults.standard.data(forKey: Self.bookmarkKey) else {
            throw NSError(
                domain: "InstallasjonsplanNative",
                code: 400,
                userInfo: [NSLocalizedDescriptionKey: "Ingen lokal mappe er koblet til."]
            )
        }
        var isStale = false
        let folderURL = try URL(
            resolvingBookmarkData: bookmarkData,
            options: [],
            relativeTo: nil,
            bookmarkDataIsStale: &isStale
        )
        let accessing = folderURL.startAccessingSecurityScopedResource()
        defer {
            if accessing { folderURL.stopAccessingSecurityScopedResource() }
        }
        if isStale, let refreshed = try? folderURL.bookmarkData(
            options: .minimalBookmark,
            includingResourceValuesForKeys: nil,
            relativeTo: nil
        ) {
            UserDefaults.standard.set(refreshed, forKey: Self.bookmarkKey)
        }
        return try body(folderURL)
    }

    private func topPresenter() -> UIViewController? {
        guard var vc = bridge?.viewController else { return nil }
        while let presented = vc.presentedViewController {
            vc = presented
        }
        return vc
    }

    private func cancelPendingIfNeeded() {
        if let prev = pendingCall {
            prev.resolve(["ok": false, "cancelled": true])
        }
        cleanupTempDir()
        pendingCall = nil
        pendingMode = nil
    }

    private func cleanupTempDir() {
        if let dir = pendingTempDir {
            try? FileManager.default.removeItem(at: dir)
            pendingTempDir = nil
        }
    }

    private func sanitizeFileName(_ raw: String) -> String {
        let last = (raw as NSString).lastPathComponent
            .replacingOccurrences(of: "/", with: "-")
            .replacingOccurrences(of: ":", with: "-")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if last.isEmpty || last == "." || last == ".." {
            return "installasjonsplan-prosjekt.installasjonsplan.json"
        }
        return last
    }

    private static func dateToEpochMs(_ date: Date?) -> Int64 {
        guard let date = date else { return 0 }
        return Int64((date.timeIntervalSince1970 * 1000.0).rounded())
    }
}
