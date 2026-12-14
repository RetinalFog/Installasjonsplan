package no.nodia.installasjonsplan;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import com.getcapacitor.BridgeActivity;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.addJavascriptInterface(new AndroidDownloadInterface(), "AndroidDownloader");
        }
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

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);

                    ContentResolver resolver = getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        throw new IllegalStateException("Kunne ikke opprette fil i Nedlastinger");
                    }
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) {
                            throw new IllegalStateException("Kunne ikke skrive til fil");
                        }
                        out.write(bytes);
                        out.flush();
                    }
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir == null) {
                        dir = getFilesDir();
                    }
                    if (!dir.exists()) {
                        dir.mkdirs();
                    }
                    File outFile = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                }

                runOnUiThread(() ->
                    Toast.makeText(
                        MainActivity.this,
                        "Lagret i Nedlastinger: " + safeName,
                        Toast.LENGTH_LONG
                    ).show()
                );
            } catch (Exception ex) {
                runOnUiThread(() ->
                    Toast.makeText(
                        MainActivity.this,
                        "Kunne ikke lagre fil: " + ex.getMessage(),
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
