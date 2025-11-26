# Face_recognition

Testing POC of face recognition

## Local web demo
1. Serve the static files (for example):
   ```bash
   python -m http.server 8001
   ```
2. Open http://localhost:8001/ in your browser.
3. Click **Start camera** and allow camera permissions.
4. Press **Freeze frame** to capture an image, then drag the **Source** and **Target** squares over the desired regions.
5. Click **Send to API** to POST the cropped regions to `http://localhost:8000/api/v1/verification/verify` using the provided API key. The similarity value is displayed in the UI when the response arrives.
