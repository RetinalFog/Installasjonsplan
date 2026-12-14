package no.nodia.installasjonsplan;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;

import com.getcapacitor.BridgeActivity;

import java.io.OutputStream;

public class MainActivity extends BridgeActivity {
    private ActivityResultLauncher<Intent> saveDocumentLauncher;
    private volatile byte[] pendingSaveBytes;
    private volatile String pendingSaveName;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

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
                    try (OutputStream out = getContentResolver().openOutputStream(uri, "w")) {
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

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.addJavascriptInterface(new AndroidDownloadInterface(), "AndroidDownloader");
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

    private class AndroidDownloadInterface {
        @JavascriptInterface
        public void saveBase64File(String base64Data, String fileName, String mimeType) {
            String safeName = sanitizeFileName(fileName);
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

        private String sanitizeFileName(String raw) {
            if (raw == null || raw.trim().isEmpty()) {
                return "nodia-installasjonsplan.bin";
            }
            String cleaned = raw.trim().replaceAll("[\\\\/:*?\"<>|]", "_");
            cleaned = cleaned.replace("..", "_");
            return cleaned.isEmpty() ? "nodia-installasjonsplan.bin" : cleaned;
        }
    }
}
