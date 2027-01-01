; Compléments à l'installateur NSIS de Tauri (`bundle.windows.nsis.installerHooks`).
;
; Le modèle de Tauri (`FileAssociation.nsh`) note, à chaque installation, le
; programme qui ouvrait nos fichiers, puis le remet à la désinstallation. Lors
; d'une mise à jour, ce programme est GANIS lui-même : une fois GANIS
; désinstallé, Windows gardait un lien vers un programme absent, et le vrai
; ancien programme était oublié.
;
; Une ligne par type de fichier de `bundle.fileAssociations` dans chacune des
; deux macros du bas (vérifié par `src/lib/installerHooks.test.ts`).

; Avant d'associer : si GANIS est déjà le programme de ce type de fichier,
; remet l'ancien (ou rien), que Tauri notera alors correctement.
!macro GANIS_BEFORE_ASSOCIATE EXT FILECLASS
  Push $R0
  Push $R1
  ReadRegStr $R0 SHELL_CONTEXT "Software\Classes\.${EXT}" ""
  ${If} $R0 == "${FILECLASS}"
    ReadRegStr $R1 SHELL_CONTEXT "Software\Classes\.${EXT}" "${FILECLASS}_backup"
    ${If} $R1 == ""
    ${OrIf} $R1 == "${FILECLASS}"
      DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}" ""
    ${Else}
      WriteRegStr SHELL_CONTEXT "Software\Classes\.${EXT}" "" "$R1"
    ${EndIf}
  ${EndIf}
  Pop $R1
  Pop $R0
!macroend

; Après la désinstallation : retire ce que GANIS a laissé. Ce qu'un autre
; programme a inscrit pour ce type de fichier est gardé.
!macro GANIS_AFTER_UNASSOCIATE EXT FILECLASS
  Push $R0
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}" "${FILECLASS}_backup"
  ReadRegStr $R0 SHELL_CONTEXT "Software\Classes\.${EXT}" ""
  ${If} $R0 == ""
  ${OrIf} $R0 == "${FILECLASS}"
    DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}" ""
    ; Clé sans aucune valeur ni sous-clé : elle ne sert plus à personne.
    EnumRegValue $R0 SHELL_CONTEXT "Software\Classes\.${EXT}" 0
    ${If} $R0 == ""
      DeleteRegKey /ifempty SHELL_CONTEXT "Software\Classes\.${EXT}"
    ${EndIf}
  ${EndIf}
  Pop $R0
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro GANIS_BEFORE_ASSOCIATE "ganix" "Projet GANIS"
  !insertmacro GANIS_BEFORE_ASSOCIATE "ganixpkg" "Paquet GANIS"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro GANIS_AFTER_UNASSOCIATE "ganix" "Projet GANIS"
  !insertmacro GANIS_AFTER_UNASSOCIATE "ganixpkg" "Paquet GANIS"
!macroend
