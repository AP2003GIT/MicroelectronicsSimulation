# NanoLab

NanoLab is a personal project for exploring microelectronics and nanoelectronics. It includes 26 interactive simulations covering semiconductor devices, carrier transport, quantum mechanics, optics, circuits, and MEMS sensors.

Move a voltage slider to see a PN junction’s depletion region change, or adjust a quantum well’s width to see how its energy and wavefunction respond. Plots, animated cross-sections, and 3D views show different aspects of the same model. Each simulation includes a short guided experiment and notes on the equations and assumptions it uses.

- **Compare Runs** overlays a pinned result with the current run. Two plot cursors measure values, differences, and slopes.
- **Notebook** lets you write, draw, highlight, and paste text or images onto papers. Papers are saved on your device and can be exported as PNGs.
- The **Windows toolbar** puts Notebook and the language selector next to NanoLab. The app remembers your choice of eight interface languages.

## Software used

- **Angular and TypeScript** provide the interface, parameter sliders, and playback controls.
- **HTML and CSS** define the layout and animated 2D cross-sections. The browser’s Canvas API draws the plots.
- **Three.js and WebGL** render interactive 3D device models that respond to the simulation.
- **Java** calculates the device behavior and sends the results to the interface through an HTTP API.
- **Node.js and npm** manage and build the frontend.
- **C#, Windows Forms, and WebView2** host the interface in its own Windows window. **jlink** bundles the local Java runtime.
- **Inno Setup** packages the Windows installer and creates the desktop shortcut.
