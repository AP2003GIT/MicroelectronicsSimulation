#ifndef AppImage
  #error Pass the NanoLab Windows app directory with /DAppImage.
#endif
#ifndef AppVersion
  #error Pass the NanoLab release version with /DAppVersion.
#endif

[Setup]
AppId={{669F2DD8-8310-4C14-8548-29681260EA7B}
AppName=NanoLab
AppVersion={#AppVersion}
VersionInfoVersion={#AppVersion}
AppPublisher=AP2003GIT
AppPublisherURL=https://github.com/AP2003GIT/MicroelectronicsSimulation
DefaultDirName={localappdata}\Programs\NanoLab
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
UninstallDisplayIcon={app}\NanoLab.exe
OutputBaseFilename=NanoLab-v{#AppVersion}-windows-x64-setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Files]
Source: "{#AppImage}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autodesktop}\NanoLab"; Filename: "{app}\NanoLab.exe"; WorkingDir: "{app}"

[Run]
Filename: "{app}\NanoLab.exe"; Description: "Launch NanoLab"; Flags: nowait postinstall skipifsilent
