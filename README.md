# Backgammon

Backgammon against the computer, with a coach that teaches you as you play. It's plain HTML, CSS and JavaScript with no dependencies and no build step, so it runs in any browser and works offline.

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

## Files

- `index.html`: the board, controls and coach panel.
- `bg-engine.js`: rules, legal-move generation, position evaluation, the computer player, the opening book and the coach's explanations. It has no browser dependencies, so it can be loaded in Node for testing (`require('./bg-engine.js')`).
- `style.css`: the shared felt-and-cream look, matching the Cribbage Counter and Casino Night.

Dice use the browser's cryptographic random number generator.
