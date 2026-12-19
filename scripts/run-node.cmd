@echo off
REM Runs one of this plugin's Node scripts with none of the environment
REM variables that make Node load code before the script's first line. The
REM same launcher as scripts/run-node, for cmd.exe and PowerShell; that file
REM says why it exists. Keep the two in step.
REM
REM Usage: run-node.cmd <script>.mjs [arguments...]
REM   <script> is a file in this folder, named without a path. Anything else
REM   exits 2 and runs nothing. At most eight arguments follow it.
REM
REM What it does not do that scripts/run-node does: drop relative PATH
REM entries. Splitting PATH in a batch file needs a program or a parser this
REM file would have to trust. NoDefaultCurrentDirectoryInExePath stops cmd.exe
REM searching the working directory first, and the working directory is the
REM plugin's own folder by the time node is looked up.

setlocal DisableDelayedExpansion

REM No goto and no label: cmd.exe can miss a label in a file saved with
REM Unix line endings, which is how this repository stores it.
if "%~1"=="" (
  echo run-node.cmd: name a .mjs script in this folder, such as statusline.mjs 1>&2
  exit /b 2
)
set "SCRIPT=%~1"
set "REFUSE="
if not "%SCRIPT:\=%"=="%SCRIPT%" set "REFUSE=1"
if not "%SCRIPT:/=%"=="%SCRIPT%" set "REFUSE=1"
if not "%SCRIPT::=%"=="%SCRIPT%" set "REFUSE=1"
if not "%SCRIPT:..=%"=="%SCRIPT%" set "REFUSE=1"
if /i not "%~x1"==".mjs" set "REFUSE=1"
if not defined REFUSE if not exist "%~dp0%SCRIPT%" set "REFUSE=1"
if defined REFUSE (
  echo run-node.cmd: name a .mjs script in this folder, such as statusline.mjs 1>&2
  exit /b 2
)

REM The list scripts/run-node unsets, and why, is in that file.
set "NODE_OPTIONS="
set "NODE_PATH="
set "NODE_REPL_EXTERNAL_MODULE="
set "NODE_ICU_DATA="
set "NODE_COMPILE_CACHE="
set "NODE_PRESERVE_SYMLINKS="
set "NODE_V8_COVERAGE="
set "NODE_REDIRECT_WARNINGS="
set "NoDefaultCurrentDirectoryInExePath=1"

cd /d "%~dp0.." || exit /b 2
node "%~dp0%SCRIPT%" %2 %3 %4 %5 %6 %7 %8 %9
exit /b %ERRORLEVEL%
