; Closing VORTAX before an install or update. The standard check stops everything whose path only begins with the install folder,
; and that includes "VORTAX Downloader" next to it. Here the folder has to match whole.
!include "getProcessInfo.nsh"
Var pid
!macro ownProcesses _DO
  nsExec::Exec `"$PowerShellPath" -NoProfile -NonInteractive -C "function own { @(Get-CimInstance Win32_Process | ? {$$_.Path -and $$_.Path.StartsWith('$INSTDIR\', 'CurrentCultureIgnoreCase')}) }; ${_DO}"`
  Pop $R0
!macroend
!macro customCheckAppRunning
  !insertmacro IS_POWERSHELL_AVAILABLE
  ${if} $IsPowerShellAvailable != 0
    !insertmacro _CHECK_APP_RUNNING ; this way goes by the exact program name
  ${else}
    ${if} ${isUpdated}
      Sleep 1300 ; time to close by itself
    ${endIf}
    !insertmacro ownProcesses "if (own) { exit 0 } else { exit 1 }"
    ${if} $R0 == 0
      ${ifNot} ${isUpdated}
        MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK vxStop
        Quit
      ${endIf}
      vxStop:
      DetailPrint "$(appClosing)"
      !insertmacro ownProcesses "foreach ($$i in 1..12) { $$p = own; if (!$$p) { exit 0 }; $$p | % { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 400 }; exit 1"
      ${if} $R0 != 0
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY vxStop
        Quit
      ${endIf}
      Sleep 300
    ${endIf}
  ${endIf}
!macroend

; The uninstaller of VORTAX 1.3.1 and older still closes the Downloader, so it is started again if it was running.
!macro customInit
  Var /GLOBAL dlWas
  ${nsProcess::FindProcess} "VORTAX Downloader.exe" $dlWas
!macroend
!macro dlAgain
  ${if} $dlWas == 0
    ${nsProcess::FindProcess} "VORTAX Downloader.exe" $0
    ${if} $0 != 0
      ReadRegStr $1 HKLM "Software\${DL_GUID}" InstallLocation
      ${if} $1 == ""
        ReadRegStr $1 HKCU "Software\${DL_GUID}" InstallLocation
      ${endif}
      ${if} ${FileExists} "$1\VORTAX Downloader.exe"
        ${StdUtils.ExecShellAsUser} $2 "$1\VORTAX Downloader.exe" "open" "--hidden"
      ${endif}
    ${endif}
  ${endif}
!macroend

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
  !insertmacro dlAgain
!macroend
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue SHCTX "Software\RegisteredApplications" "VORTAX"
    DeleteRegKey SHCTX "Software\Clients\StartMenuInternet\VORTAX"
    DeleteRegKey SHCTX "Software\Classes\VORTAXHTML"
  ${endIf}
!macroend
