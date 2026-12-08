# IMgToBook-minecraft-sftp

IMgToBook is a desktop content-authoring and publishing tool for a configured
Minecraft server. It prepares images, video clips, books and branching dialogues,
generates Minecraft function files, and transfers the required files over SFTP.

The app does not run a Minecraft server. In-game behaviour is provided by the
server's plugins and datapack functions.

## Screenshots

### Images tab

![Images tab with the local content browser and book panel](screenshots/images-tab.png)

### Dialog editor

![Node-based dialogue editor with a dialogue preview and editing controls](screenshots/dialogs-editor.png)

### Book editor

![Two-page Minecraft book editor with command tags](screenshots/books-editor.png)

## Features

The application is organized into four tabs:

- **Images:** browse JPG, JPEG and PNG files, collect them into a book, set image
  scale, generate the corresponding Minecraft function files and upload the
  images and functions to the configured server paths.
- **Clips:** collect MP4 files, choose a playback slot, convert video to the
  frame format used by the server, extract audio when present, and upload the
  clip data. The app caches processed clips to avoid repeating conversion when
  re-uploading an unchanged source. It also creates a book for launching clips.
- **Books:** import and edit text-based Minecraft codices. Supported command
  tags can add images, clips, coordinate-based clips, teleports and other
  actions to a book. The editor lays out pages and keeps command labels separate
  from their generated commands.
- **Dialogs:** edit and preview node-based character dialogues with options,
  checks and entry actions. Export generates dialogue `.mcfunction` files for
  the configured datapack path.

The dialogue view also has a command-block editor for describing an in-world
object, its installation command and an optional command-block scenario.

SFTP features include selecting remote clip folders, uploading generated assets
and functions, and managing clip folders. Some management actions delete remote
files; review the confirmation and target paths before using them.

## Requirements

- Node.js and npm
- A Minecraft server configured with the compatible plugins and datapack
  functions required by the content being published
- SFTP access to that server for upload and remote management features

The clips workflow uses the bundled `ffmpeg-static` dependency. Generated output
depends on the server-side plugin and datapack configuration; this application
does not install or configure those server components.

## Setup

Install dependencies:

```bash
npm install
```

Create a local `config.json` from `config_example.json` and configure the SFTP
connection, remote paths, owner and book/clip settings required by your server.
Keep `config.json` private: it can contain the SFTP password and must not be
committed.

Start the application:

```bash
npm start
```

Build the portable Windows application:

```bash
npm run build-win
```

## Publishing Workflow

1. Prepare or select the source content in the relevant tab.
2. Review the generated book, dialogue or clip configuration in the app.
3. Select the configured server folder or destination.
4. Run the export/upload action and review its status messages.
5. Apply any required server-side reload or installation steps for the plugins
   and datapack. Those steps depend on the server setup and are not performed by
   the app automatically.

Dialogues and their supported tags are documented in `команды_codex.txt` and the
example files under `dialogs/`.

## Project Structure

```text
src/main/       Electron main process, clip conversion and SFTP operations
src/preload/    restricted renderer API
src/renderer/   Images, Clips, Books and Dialogs UI and editors
dialogs/        editable dialogue sources and command-block descriptions
books/          generated book functions
```

## Notes

- The configured server paths and plugin behaviour are specific to the target
  Minecraft installation. Review `config_example.json` and the server-side
  datapack/plugin setup before publishing content.
- The Browse dialog may appear behind the application window when reopened on
  Linux; this is a known issue.
- Never commit real credentials, player UUIDs or private server configuration.
