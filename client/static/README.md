Static frontend (no backend required)

This version uses the browser BroadcastChannel API to simulate realtime between multiple tabs/windows on the same machine.

Open `client/static/index.html` in two browser tabs and enter two different names to chat. Messages persist in `localStorage` per room.

If you prefer a local static server (recommended), run:

```powershell
cd "c:\Users\HP\OneDrive\Desktop\Chat_App\client\static"
python -m http.server 5173
```

Then open `http://localhost:5173`.
