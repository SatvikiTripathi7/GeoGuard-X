# GeoGuard X — Frontend

## Folder Structure
```
GeoGuardX/
├── index.html       ← Open this in your browser
├── css/
│   └── style.css    ← All styles
├── js/
│   └── main.js      ← All logic (upload, analysis, canvas, report)
└── README.md
```

## How to Run

### Option 1 — VS Code (recommended)
1. Open VS Code
2. File → Open Folder → select the GeoGuardX folder
3. Install the "Live Server" extension (search in Extensions panel)
4. Right-click index.html → "Open with Live Server"
5. App opens at http://localhost:5500

### Option 2 — Just double-click
Double-click index.html — it opens directly in your browser.
(Drag & drop upload may not work in this mode due to browser security.
Use the click-to-browse upload instead.)

## How to Use
1. Click the upload zone (or drag & drop) to upload a satellite image
2. Select the disaster type from the dropdown
3. Click RUN ANALYSIS
4. Watch the simulation run — boxes are drawn on your actual uploaded image
5. Switch between BEFORE/AFTER, DAMAGE MAP, and OVERLAY tabs
6. Click GENERATE REPORT to see the summary, then download it

## Note on the ML Model
This is the frontend prototype. The damage detection boxes are
simulated on top of your real uploaded image to demonstrate what
YOLOv8 output looks like. In the full version, a Python Flask
backend (app.py + model.py) connects here and runs real YOLOv8
detection — which is the next step in the project.
