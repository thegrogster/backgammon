# Backgammon

Backgammon against the computer, with a coach that teaches you as you play, or online against a friend. It's plain HTML, CSS and JavaScript with no build step. Playing the computer works offline.

Play it at https://thegrogster.github.io/backgammon/, or download the folder and open `index.html`.

## Features

- **Computer opponent** on Easy, Medium or Hard. Hard looks one roll ahead. In self-play it beats Medium about two games in three, and Easy about nine in ten.
- **Click to move.** Click a checker to see every spot it can reach, and moves that use both dice happen in one click. Undo works until you press Done. Only legal moves are allowed.
- **Coach (tutorial mode)**, which you can turn on and off during play:
  - It explains the plan for the position.
  - It shows the best move with arrows and says why (hits, points made, risk counted in rolls out of 36, the race).
  - It follows you move by move, and grades your move (Best, Good, Okay, Mistake, Blunder) before you confirm it.
- **Your record** (wins, losses, gammons and points) is saved in your browser.
- A built-in rules refresher.
- Keys: `Space` roll, `Enter` done, `U` undo, `Esc` deselect.

There's no doubling cube. Gammons count 2 points and backgammons 3.

## Playing a friend online

Choose **Play a friend online**, enter your name and tap **Host a game**. Send the invite link (or the five-letter room code) to your friend. When they open it and tap **Join game**, the game starts.

- **The coach is off in online games.** It, its arrows and its settings only exist when you play the computer.
- **Direct connection.** Moves go straight between the two browsers over WebRTC, using [PeerJS](https://peerjs.com/) (MIT licence, bundled as `peerjs.min.js`). The free PeerJS cloud server only introduces the two browsers. If a network blocks direct connections, PeerJS's free relay servers are tried. Nothing is stored on any server.
- **The host is the referee.** The host's browser rolls every die, checks every move against the rules (an illegal move is refused) and keeps the official game.
- **Leaving is fine.** Both browsers save the game after every change. If either player reloads, closes the tab, loses signal or locks their phone, the other sees a "waiting for them to come back" message. The game continues from the same spot when they return: reopen the page or the link on the **same device and browser**. A move made while disconnected is saved and sent on reconnect.
- **Limits.** Both players need the page open at the same time for play to continue; there's no "move now, reply tomorrow". If the guest needs to switch devices, the host can tap **Let a new device join**. The game can't be moved to another device on the host's side.

## Files

- `index.html`: the board, controls and coach panel.
- `bg-engine.js`: rules, legal-move generation, position evaluation, the computer player, the opening book and the coach's explanations. It has no browser dependencies, so it can be loaded in Node for testing (`require('./bg-engine.js')`).
- `style.css`: the shared felt-and-cream look, matching the Cribbage Counter and Casino Night.
- `peerjs.min.js` and `PEERJS-LICENSE`: PeerJS 1.5.5 from npm (integrity-checked against the npm registry). It's only loaded when you go online.

Dice use the browser's cryptographic random number generator.
