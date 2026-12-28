Unicode true
RequestExecutionLevel user
SetCompressor /SOLID lzma
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!define NAME "型格穿搭实验室"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\StyleLab"
Name "${NAME} ${VERSION}"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\StyleLab"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Style Lab"
VIAddVersionKey "CompanyName" "ou-opr"
VIAddVersionKey "FileDescription" "型格穿搭实验室安装程序"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "ou-opr"
!define MUI_ICON "StyleLab.ico"
!define MUI_UNICON "StyleLab.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "欢迎安装型格穿搭实验室"
!define MUI_WELCOMEPAGE_TEXT "搭配推荐、3D 试衣和衣物识别已集成在桌面应用中。$\r$\n$\r$\n安装仅对当前用户生效，使用 Microsoft Edge WebView2 运行时。$\r$\n$\r$\n首次使用可按 F1 打开桌面菜单，导入从网页版导出的 JSON 备份。更新前请关闭正在运行的型格。"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\StyleLab.exe"
!define MUI_FINISHPAGE_RUN_TEXT "启动型格穿搭实验室"
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "卸载将移除程序和快捷方式。已保存的衣橱、照片、偏好和穿搭日历会继续保留在当前用户的应用数据目录中。"
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "本安装包需要 64 位 Windows。" /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section "Style Lab"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  SetOverwrite on
  ClearErrors
  File /oname=StyleLab.exe "${SOURCE}"
  IfErrors 0 +2
    Abort "无法写入应用，请关闭型格后重试。"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  ; Isolated test installs have no registry entries or shortcuts.
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} "$0" "/TEST" $1
  ${IfNot} ${Errors}
    Return
  ${EndIf}
  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\StyleLab.exe"
  CreateShortcut "$DESKTOP\${NAME}.lnk" "$INSTDIR\StyleLab.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "Publisher" "ou-opr"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\StyleLab.exe"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "URLInfoAbout" "https://github.com/ou-opr/menstyle-lab"
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ClearErrors
  Delete "$INSTDIR\StyleLab.exe"
  IfErrors 0 +2
    Abort "请先关闭型格，再卸载。"
  ReadRegStr $0 HKCU "${KEY}" "InstallLocation"
  ${If} $0 == $INSTDIR
    Delete "$SMPROGRAMS\${NAME}.lnk"
    Delete "$DESKTOP\${NAME}.lnk"
    DeleteRegKey HKCU "${KEY}"
  ${EndIf}
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
