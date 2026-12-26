package no.nodia.installasjonsplan;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class MainActivity extends BridgeActivity {
    private static final String PREFS_NAME = "installasjonsplan_folder_prefs";
    private static final String PREF_TREE_URI = "connected_tree_uri";
    private static final String PREF_TREE_NAME = "connected_tree_name";

    private ActivityResultLauncher<Intent> saveDocumentLauncher;
    private ActivityResultLauncher<Intent> openFolderTreeLauncher;
    private volatile byte[] pendingSaveBytes;
    private volatile String pendingSaveName;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Ensure dark, readable status & navigation bar icons on our light header/background
        WindowInsetsControllerCompat insetsController = WindowCompat.getInsetsController(
            getWindow(),
            getWindow().getDecorView()
        );
        if (insetsController != null) {
            insetsController.setAppearanceLightStatusBars(true);
            insetsController.setAppearanceLightNavigationBars(true);
        }

        saveDocumentLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                byte[] data = pendingSaveBytes;
                String fallbackName = pendingSaveName;
                pendingSaveBytes = null;
                pendingSaveName = null;

                if (
                    result.getResultCode() == Activity.RESULT_OK &&
                    result.getData() != null &&
                    result.getData().getData() != null &&
                    data != null
                ) {
                    Uri uri = result.getData().getData();
                    try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                        if (out == null) {
                            throw new IllegalStateException("Kunne ikke åpne valgt filplassering");
                        }
                        out.write(data);
                        out.flush();

                        String shownName = resolveDisplayName(uri, fallbackName);
                        Toast.makeText(
                            MainActivity.this,
                            "Lagret: " + shownName,
                            Toast.LENGTH_LONG
                        ).show();
                    } catch (Exception ex) {
                        Toast.makeText(
                            MainActivity.this,
                            "Kunne ikke lagre fil: " + ex.getMessage(),
                            Toast.LENGTH_LONG
                        ).show();
                    }
                }
            }
        );

        openFolderTreeLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                JSONObject payload = new JSONObject();
                try {
                    if (
                        result.getResultCode() == Activity.RESULT_OK &&
                        result.getData() != null &&
                        result.getData().getData() != null
                    ) {
                        Uri treeUri = result.getData().getData();
                        int takeFlags =
                            result.getData().getFlags() &
                            (Intent.FLAG_GRANT_READ_URI_PERMISSION |
                                Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                        if (takeFlags == 0) {
                            takeFlags =
                                Intent.FLAG_GRANT_READ_URI_PERMISSION |
                                Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
                        }
                        try {
                            getContentResolver().takePersistableUriPermission(treeUri, takeFlags);
                        } catch (Exception ignored) {
                            // Some providers don't support persistable grants; still keep session URI
                        }

                        String folderName = resolveTreeDisplayName(treeUri);
                        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                        prefs
                            .edit()
                            .putString(PREF_TREE_URI, treeUri.toString())
                            .putString(PREF_TREE_NAME, folderName)
                            .apply();

                        payload.put("ok", true);
                        payload.put("folderName", folderName);
                        payload.put("uri", treeUri.toString());
                    } else {
                        payload.put("ok", false);
                        payload.put("cancelled", true);
                    }
                } catch (Exception ex) {
                    try {
                        payload.put("ok", false);
                        payload.put("error", ex.getMessage());
                    } catch (Exception ignored) {}
                }

                String jsonPayload = payload.toString();
                runOnUiThread(() -> {
                    if (this.bridge != null && this.bridge.getWebView() != null) {
                        this.bridge
                            .getWebView()
                            .evaluateJavascript(
                                "window.__onAndroidFolderPicked && window.__onAndroidFolderPicked(" +
                                    JSONObject.quote(jsonPayload) +
                                    ");",
                                null
                            );
                    }
                });
            }
        );

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.addJavascriptInterface(new AndroidDownloadInterface(), "AndroidDownloader");
            webView.addJavascriptInterface(new AndroidFolderInterface(), "AndroidFolderBridge");
            webView.addJavascriptInterface(new AndroidSystemUiInterface(), "AndroidSystemUi");
        }
    }

    private String resolveDisplayName(Uri uri, String fallback) {
        try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) {
                        return name.trim();
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall back cleanly to original file name
        }
        return (fallback != null && !fallback.isEmpty()) ? fallback : "fil";
    }

    private String resolveTreeDisplayName(Uri treeUri) {
        try {
            String docId = DocumentsContract.getTreeDocumentId(treeUri);
            Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
            String name = resolveDisplayName(docUri, "");
            if (name != null && !name.trim().isEmpty() && !name.equals("fil")) {
                return name.trim();
            }
            if (docId != null && !docId.isEmpty()) {
                int colon = docId.lastIndexOf(':');
                String tail = colon >= 0 ? docId.substring(colon + 1) : docId;
                if (!tail.isEmpty()) {
                    return tail;
                }
            }
        } catch (Exception ignored) {}
        return "Valgt mappe";
    }

    private Uri getPersistedTreeUri() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String raw = prefs.getString(PREF_TREE_URI, null);
        if (raw == null || raw.trim().isEmpty()) return null;
        try {
            return Uri.parse(raw);
        } catch (Exception ignored) {
            return null;
        }
    }

    private Uri findChildDocumentByName(Uri treeUri, String targetName) {
        ContentResolver cr = getContentResolver();
        String parentDocId = DocumentsContract.getTreeDocumentId(treeUri);
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId);
        String[] projection = new String[] {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        };
        try (Cursor cursor = cr.query(childrenUri, projection, null, null, null)) {
            if (cursor != null) {
                while (cursor.moveToNext()) {
                    String docId = cursor.getString(0);
                    String displayName = cursor.getString(1);
                    if (displayName != null && displayName.equalsIgnoreCase(targetName)) {
                        return DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
                    }
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private String sanitizeFileName(String raw, String fallback) {
        if (raw == null || raw.trim().isEmpty()) {
            return fallback;
        }
        String cleaned = raw.trim().replaceAll("[\\\\/:*?\"<>|]", "_");
        cleaned = cleaned.replace("..", "_");
        return cleaned.isEmpty() ? fallback : cleaned;
    }

    private class AndroidSystemUiInterface {
        @JavascriptInterface
        public void setDarkTheme(boolean isDark) {
            runOnUiThread(() -> {
                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
                    getWindow(),
                    getWindow().getDecorView()
                );
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(!isDark);
                    controller.setAppearanceLightNavigationBars(!isDark);
                }
            });
        }
    }

    private class AndroidDownloadInterface {
        @JavascriptInterface
        public void saveBase64File(String base64Data, String fileName, String mimeType) {
            String safeName = sanitizeFileName(fileName, "installasjonsplan.bin");
            String safeMime = (mimeType != null && !mimeType.trim().isEmpty())
                ? mimeType.trim()
                : "application/octet-stream";

            try {
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                pendingSaveBytes = bytes;
                pendingSaveName = safeName;

                runOnUiThread(() -> {
                    try {
                        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType(safeMime);
                        intent.putExtra(Intent.EXTRA_TITLE, safeName);
                        saveDocumentLauncher.launch(intent);
                    } catch (Exception ex) {
                        pendingSaveBytes = null;
                        pendingSaveName = null;
                        Toast.makeText(
                            MainActivity.this,
                            "Kunne ikke åpne filvelger: " + ex.getMessage(),
                            Toast.LENGTH_LONG
                        ).show();
                    }
                });
            } catch (Exception ex) {
                pendingSaveBytes = null;
                pendingSaveName = null;
                runOnUiThread(() ->
                    Toast.makeText(
                        MainActivity.this,
                        "Kunne ikke klargjøre fil for lagring: " + ex.getMessage(),
                        Toast.LENGTH_LONG
                    ).show()
                );
            }
        }
    }

    private class AndroidFolderInterface {
        @JavascriptInterface
        public boolean isSupported() {
            return true;
        }

        @JavascriptInterface
        public String getConnectedFolderInfo() {
            JSONObject obj = new JSONObject();
            try {
                Uri treeUri = getPersistedTreeUri();
                if (treeUri != null) {
                    SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                    String name = prefs.getString(PREF_TREE_NAME, "Valgt mappe");
                    obj.put("connected", true);
                    obj.put("folderName", name);
                    obj.put("uri", treeUri.toString());
                } else {
                    obj.put("connected", false);
                }
            } catch (Exception ignored) {}
            return obj.toString();
        }

        @JavascriptInterface
        public void pickFolder() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    intent.addFlags(
                        Intent.FLAG_GRANT_READ_URI_PERMISSION |
                        Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
                        Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
                        Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
                    );
                    openFolderTreeLauncher.launch(intent);
                } catch (Exception ex) {
                    JSONObject err = new JSONObject();
                    try {
                        err.put("ok", false);
                        err.put("error", ex.getMessage());
                    } catch (Exception ignored) {}
                    if (bridge != null && bridge.getWebView() != null) {
                        bridge
                            .getWebView()
                            .evaluateJavascript(
                                "window.__onAndroidFolderPicked && window.__onAndroidFolderPicked(" +
                                    JSONObject.quote(err.toString()) +
                                    ");",
                                null
                            );
                    }
                }
            });
        }

        @JavascriptInterface
        public void disconnectFolder() {
            Uri prev = getPersistedTreeUri();
            if (prev != null) {
                try {
                    getContentResolver().releasePersistableUriPermission(
                        prev,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION |
                            Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    );
                } catch (Exception ignored) {}
            }
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            prefs.edit().remove(PREF_TREE_URI).remove(PREF_TREE_NAME).apply();
        }

        @JavascriptInterface
        public String listProjectFiles() {
            JSONObject res = new JSONObject();
            try {
                Uri treeUri = getPersistedTreeUri();
                if (treeUri == null) {
                    res.put("ok", false);
                    res.put("error", "Ingen lokal mappe er valgt.");
                    return res.toString();
                }

                ContentResolver cr = getContentResolver();
                String parentDocId = DocumentsContract.getTreeDocumentId(treeUri);
                Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(
                    treeUri,
                    parentDocId
                );
                String[] projection = new String[] {
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                    DocumentsContract.Document.COLUMN_SIZE,
                    DocumentsContract.Document.COLUMN_LAST_MODIFIED,
                };

                JSONArray files = new JSONArray();
                try (Cursor cursor = cr.query(childrenUri, projection, null, null, null)) {
                    if (cursor != null) {
                        while (cursor.moveToNext()) {
                            String name = cursor.getString(1);
                            String mime = cursor.getString(2);
                            long size = cursor.isNull(3) ? 0L : cursor.getLong(3);
                            long lastMod = cursor.isNull(4) ? 0L : cursor.getLong(4);

                            if (
                                name == null ||
                                DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)
                            ) {
                                continue;
                            }
                            String lower = name.toLowerCase();
                            if (lower.endsWith(".json")) {
                                JSONObject f = new JSONObject();
                                f.put("name", name);
                                f.put("size", size);
                                f.put("lastModified", lastMod);
                                files.put(f);
                            }
                        }
                    }
                }
                res.put("ok", true);
                res.put("files", files);
            } catch (Exception ex) {
                try {
                    res.put("ok", false);
                    res.put("error", ex.getMessage());
                } catch (Exception ignored) {}
            }
            return res.toString();
        }

        @JavascriptInterface
        public String getFileInfo(String fileName) {
            JSONObject res = new JSONObject();
            try {
                Uri treeUri = getPersistedTreeUri();
                if (treeUri == null) {
                    res.put("ok", false);
                    res.put("exists", false);
                    return res.toString();
                }
                Uri docUri = findChildDocumentByName(treeUri, fileName);
                if (docUri == null) {
                    res.put("ok", true);
                    res.put("exists", false);
                    return res.toString();
                }
                long lastMod = 0L;
                long size = 0L;
                String[] proj = new String[] {
                    DocumentsContract.Document.COLUMN_LAST_MODIFIED,
                    DocumentsContract.Document.COLUMN_SIZE,
                };
                try (Cursor c = getContentResolver().query(docUri, proj, null, null, null)) {
                    if (c != null && c.moveToFirst()) {
                        lastMod = c.isNull(0) ? 0L : c.getLong(0);
                        size = c.isNull(1) ? 0L : c.getLong(1);
                    }
                }
                res.put("ok", true);
                res.put("exists", true);
                res.put("name", resolveDisplayName(docUri, fileName));
                res.put("size", size);
                res.put("lastModified", lastMod);
            } catch (Exception ex) {
                try {
                    res.put("ok", false);
                    res.put("exists", false);
                    res.put("error", ex.getMessage());
                } catch (Exception ignored) {}
            }
            return res.toString();
        }

        @JavascriptInterface
        public String readProjectFile(String fileName) {
            JSONObject res = new JSONObject();
            try {
                Uri treeUri = getPersistedTreeUri();
                if (treeUri == null) {
                    res.put("ok", false);
                    res.put("error", "Ingen lokal mappe er valgt.");
                    return res.toString();
                }
                if (fileName == null || !fileName.toLowerCase().endsWith(".json")) {
                    res.put("ok", false);
                    res.put("error", "Kun JSON-prosjektfiler kan åpnes fra mappen.");
                    return res.toString();
                }
                Uri docUri = findChildDocumentByName(treeUri, fileName);
                if (docUri == null) {
                    res.put("ok", false);
                    res.put("error", "Fant ikke filen i mappen: " + fileName);
                    return res.toString();
                }
                final long maxBytes = 100L * 1024L * 1024L;
                try (
                    InputStream in = getContentResolver().openInputStream(docUri);
                    ByteArrayOutputStream out = new ByteArrayOutputStream()
                ) {
                    if (in == null) {
                        throw new IllegalStateException("Kunne ikke lese filen.");
                    }
                    byte[] buf = new byte[8192];
                    int read;
                    long total = 0;
                    while ((read = in.read(buf)) != -1) {
                        total += read;
                        if (total > maxBytes) {
                            throw new IllegalStateException("Filen er for stor (maks 100 MB).");
                        }
                        out.write(buf, 0, read);
                    }
                    res.put("ok", true);
                    res.put("base64", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                    long lastMod = 0L;
                    try (
                        Cursor c = getContentResolver().query(
                            docUri,
                            new String[] { DocumentsContract.Document.COLUMN_LAST_MODIFIED },
                            null,
                            null,
                            null
                        )
                    ) {
                        if (c != null && c.moveToFirst() && !c.isNull(0)) {
                            lastMod = c.getLong(0);
                        }
                    } catch (Exception ignored) {}
                    res.put("lastModified", lastMod);
                }
            } catch (Exception ex) {
                try {
                    res.put("ok", false);
                    res.put("error", ex.getMessage());
                } catch (Exception ignored) {}
            }
            return res.toString();
        }

        @JavascriptInterface
        public String writeProjectFile(String fileName, String base64Content) {
            JSONObject res = new JSONObject();
            try {
                Uri treeUri = getPersistedTreeUri();
                if (treeUri == null) {
                    res.put("ok", false);
                    res.put("error", "Ingen lokal mappe er valgt.");
                    return res.toString();
                }
                String safeName = sanitizeFileName(fileName, "prosjekt.installasjonsplan.json");
                byte[] bytes = Base64.decode(base64Content, Base64.DEFAULT);

                ContentResolver cr = getContentResolver();
                Uri docUri = findChildDocumentByName(treeUri, safeName);
                if (docUri == null) {
                    String parentDocId = DocumentsContract.getTreeDocumentId(treeUri);
                    Uri parentDocUri = DocumentsContract.buildDocumentUriUsingTree(
                        treeUri,
                        parentDocId
                    );
                    docUri = DocumentsContract.createDocument(
                        cr,
                        parentDocUri,
                        "application/json",
                        safeName
                    );
                }
                if (docUri == null) {
                    throw new IllegalStateException("Kunne ikke opprette filen i mappen.");
                }
                try (OutputStream out = cr.openOutputStream(docUri, "wt")) {
                    if (out == null) {
                        throw new IllegalStateException("Kunne ikke skrive til filen.");
                    }
                    out.write(bytes);
                    out.flush();
                }
                res.put("ok", true);
                res.put("fileName", resolveDisplayName(docUri, safeName));
                long lastMod = System.currentTimeMillis();
                try (
                    Cursor c = cr.query(
                        docUri,
                        new String[] { DocumentsContract.Document.COLUMN_LAST_MODIFIED },
                        null,
                        null,
                        null
                    )
                ) {
                    if (c != null && c.moveToFirst() && !c.isNull(0)) {
                        lastMod = c.getLong(0);
                    }
                } catch (Exception ignored) {}
                res.put("lastModified", lastMod);
            } catch (Exception ex) {
                try {
                    res.put("ok", false);
                    res.put("error", ex.getMessage());
                } catch (Exception ignored) {}
            }
            return res.toString();
        }
    }
}
