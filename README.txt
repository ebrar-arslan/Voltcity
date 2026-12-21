VoltCity - EE303 Term Project (Ebrar Arslan)

QUICK START: double-click PLAY_VoltCity.html (opens the game in the browser,
needs internet). Nothing to install.

PLAY ONLINE (same thing as a link):
  https://ebrar-arslan.github.io/Voltcity/
  - "Solo rehearsal": play alone against bots on one computer.
  - "Class game" (#host): projector screen + phones join by QR code.

SOURCE CODE:
  https://github.com/ebrar-arslan/Voltcity

RUN LOCALLY (offline, solo mode):
  Browsers block JavaScript modules when index.html is double-clicked,
  so serve the folder instead:
    1) Open a terminal in this folder
    2) python -m http.server 8000
    3) Open http://localhost:8000 in Chrome/Edge
  (Phone multiplayer needs internet.)

Engine: js/engine.js (economic dispatch DC-OPF, LMP, Newton-Raphson AC
power flow). Engineer tab on the host screen shows schedule vs actual,
hourly cost, losses, limit violations and assumptions.
