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
!macroend
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue SHCTX "Software\RegisteredApplications" "VORTAX"
    DeleteRegKey SHCTX "Software\Clients\StartMenuInternet\VORTAX"
    DeleteRegKey SHCTX "Software\Classes\VORTAXHTML"
  ${endIf}
!macroend
