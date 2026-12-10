# NanoLab

NanoLab is an interactive microelectronics simulator built with Angular and Java.

- **Angular and TypeScript** provide the interface, parameter sliders, and playback controls.
- **HTML and CSS** define the layout and animated 2D cross-sections. The browser’s Canvas API draws the plots.
- **Three.js and WebGL** render interactive 3D device models that respond to the simulation.
- **Java** calculates the device behavior and sends the results to the interface through an HTTP API.
- **Node.js and npm** manage and build the frontend.
- **Windows Forms and WebView2** host the interface in its own Windows window. **jlink** bundles the local Java runtime.
- **Inno Setup** packages the Windows installer and creates the desktop shortcut.
