; VORTAX Downloader: a ticked box on its own page. It is fetched while installing, so this installer stays small and nobody who says no gets it.
!macro customPageAfterChangeDir
  !include nsDialogs.nsh
  Var dlBox
  Var dlWanted
  Page custom dlPage dlLeave
  Function dlPage
    StrCpy $dlWanted 0
    ${if} ${isUpdated}
      Abort
    ${endif}
    ReadRegStr $0 HKCU "Software\${DL_GUID}" InstallLocation
    ${if} $0 == ""
      ReadRegStr $0 HKLM "Software\${DL_GUID}" InstallLocation
    ${endif}
    ${if} $0 != ""
      Abort
    ${endif}
    !insertmacro MUI_HEADER_TEXT "VORTAX Downloader" "Fast downloads, with a button on videos and pictures"
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateCheckbox} 0 6u 100% 12u "&Also install VORTAX Downloader"
    Pop $dlBox
    ${NSD_Check} $dlBox
    ${NSD_CreateLabel} 12u 24u 95% 60u "It downloads files, videos and pictures faster, and lets you choose the quality. It is a separate program: it starts with Windows in the background (you can turn that off), and you can remove it at any time.$\r$\n$\r$\nAbout 180 MB is downloaded now. Untick the box if you do not want it."
    Pop $0
    nsDialogs::Show
  FunctionEnd
  Function dlLeave
    ${NSD_GetState} $dlBox $dlWanted
  FunctionEnd
!macroend
!macro dlInstall
  ${if} $dlWanted == 1
    DetailPrint "Downloading VORTAX Downloader..."
    inetc::get /CAPTION "VORTAX Downloader" /RESUME "" "${DL_URL}" "$PLUGINSDIR\downloader.exe" /END
    Pop $0
    ${if} $0 == "OK"
      DetailPrint "Installing VORTAX Downloader..."
      ${if} $installMode == "all"
        ExecWait '"$PLUGINSDIR\downloader.exe" /S /allusers'
        ReadRegStr $1 HKLM "Software\${DL_GUID}" InstallLocation
      ${else}
        ExecWait '"$PLUGINSDIR\downloader.exe" /S /currentuser'
        ReadRegStr $1 HKCU "Software\${DL_GUID}" InstallLocation
      ${endif}
      ${if} $1 != ""
        StrCpy $0 "OK"
        ${StdUtils.ExecShellAsUser} $2 "$1\VORTAX Downloader.exe" "open" "--hidden"
      ${else}
        StrCpy $0 "failed"
      ${endif}
      Delete "$PLUGINSDIR\downloader.exe"
    ${endif}
    ${if} $0 != "OK"
    ${andif} $0 != "Cancelled"
      MessageBox MB_OK|MB_ICONINFORMATION "VORTAX is installed, but VORTAX Downloader could not be added ($0). You can get it later from github.com/v0rt4x/vortax-downloader" /SD IDOK
    ${endif}
  ${endif}
!macroend
!define DL_GUID "8b6eb005-1248-5ded-8807-57b5a6f4dc61" ; from its appId, app.vortax.downloader
!define DL_URL "https://github.com/v0rt4x/vortax-downloader/releases/download/v1.0.0/VORTAX-Downloader-Setup-1.0.0.exe" ; it updates itself afterwards

; Lets Windows list VORTAX under Settings > Default apps. The user makes the choice.
!macro customInstall
  WriteRegStr SHCTX "Software\Classes\VORTAXHTML" "" "VORTAX page"
  WriteRegStr SHCTX "Software\Classes\VORTAXHTML" "URL Protocol" ""
  WriteRegStr SHCTX "Software\Classes\VORTAXHTML\DefaultIcon" "" "$INSTDIR\VORTAX.exe,0"
  WriteRegStr SHCTX "Software\Classes\VORTAXHTML\shell\open\command" "" '"$INSTDIR\VORTAX.exe" "%1"'
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\VORTAX" "" "VORTAX"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\VORTAX\DefaultIcon" "" "$INSTDIR\VORTAX.exe,0"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\VORTAX\shell\open\command" "" '"$INSTDIR\VORTAX.exe"'
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\VORTAX\Capabilities" "ApplicationName" "VORTAX"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\VORTAX\Capabilities" "ApplicationDescription" "VORTAX web browser"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\VORTAX\Capabilities" "ApplicationIcon" "$INSTDIR\VORTAX.exe,0"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\VORTAX\Capabilities\StartMenu" "StartMenuInternet" "VORTAX"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\VORTAX\Capabilities\URLAssociations" "http" "VORTAXHTML"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\VORTAX\Capabilities\URLAssociations" "https" "VORTAXHTML"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\VORTAX\Capabilities\FileAssociations" ".htm" "VORTAXHTML"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\VORTAX\Capabilities\FileAssociations" ".html" "VORTAXHTML"
  WriteRegStr SHCTX "Software\RegisteredApplications" "VORTAX" "Software\Clients\StartMenuInternet\VORTAX\Capabilities"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  !insertmacro dlInstall
!macroend
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue SHCTX "Software\RegisteredApplications" "VORTAX"
    DeleteRegKey SHCTX "Software\Clients\StartMenuInternet\VORTAX"
    DeleteRegKey SHCTX "Software\Classes\VORTAXHTML"
  ${endIf}
!macroend
