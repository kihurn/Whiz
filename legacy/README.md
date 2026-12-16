# Whiz

Whiz is a local study-pack library for Node.js 24 or later. It uses the built-in HTTP server and SQLite and needs no package installation or AI service.

## Run locally

Run `npm start` from this folder, then open <http://127.0.0.1:4173/>. Set `PORT` before startup to use a different port. Whiz listens on the loopback interface. A link opens on the computer running Whiz while the server is active.

Anyone using this Whiz instance can choose **Manage decks** to edit the shared library. The database stays in the ignored `.data` folder. To back up every draft and share setting, stop the server and copy that folder.

## Publish a pack locally

1. Choose **Manage decks** and create a pack or import a JSON file. Published decks appear in the searchable library. Review the additions and updates, then choose **Confirm and save**.
2. Open the pack and choose **Preview saved draft**. Use **Publish pack** to make the snapshot available to learners.
3. Choose **Copy public link**. Later edits stay in the draft until you republish. **Revoke public link** disables the current link. Publishing again after revocation creates a different link.

Stable item IDs make imports repeatable. Leaving an item out of a file preserves it. Use **Remove** in the editor, review the listed deletions, and confirm to delete it. **Export JSON** downloads a complete editable pack.

The library import panel links to the [v1 schema](public/pack.schema.json), [complete example](public/example.json), and [generation prompt](public/generation-prompt.txt). The example includes a structured Bonus question with two labeled parts.

## Wakefulness & Sleep

The seed reproduces the public [Biopsych Revision](https://biopsych-revision-c6by8o.gracefulknack33.chatgpt.site) pack. Its five topics contain 39 flashcards, 112 multiple-choice questions and 15 short answers. Original extra-material flags map to Bonus. The source had no short-answer difficulties, so those items are marked intermediate. The original question and answer text is preserved.

Learners can reopen a pack in the same browser to continue. Browser progress is scoped to the draft or published pack and its content version. Share revocation prevents future loads. Content already delivered to a learner may remain in that learner�s open browser or saved copy.

## Verification

Run `npm test` to check imports, validation, quiz selection, scoring, publication and revocation. The server tests create temporary databases and make loopback requests.

Each deck has a menu for removing it from the library. Confirmation revokes its study link and retains its draft. Choose **My progress** to create or switch learner profiles on a shared browser. Progress stays in that browser.
