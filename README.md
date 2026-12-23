# Pegceptron

**An AI made of falling marbles. Draw something, and marbles fall from your lines, bounce through trained pegs and vote on what it is.**

![A drawn fish turns into marbles that fall through pegs and land in the fish jar](media/demo.gif)

It knows four things: ice cream, fish, house and umbrella. It gets **88.5% right** on 8,000 doodles by real people that were kept out of training. Guessing would get 25%.

## Try it

Open the [live page](https://ayazai.github.io/pegceptron/) or `index.html`. It is one file and needs no server, key or download.

- **Draw** on the board and drop the marbles, or use a doodle someone else drew.
- **Slide the training back** to see the same drawing fall through untrained pegs.
- **Show what each spot votes for** to see what the pegs have learned.
- **Move pegs by hand**, then test your version on 400 doodles.

## How it works

1. Your drawing is centred on a 12×12 grid. Every square your line touches holds a marble, and it is refilled twice, so each square gets three votes.
2. The marbles fall past 147 pegs into 16 coloured slots. Each colour is one answer.
3. The jar with the most marbles wins.

The peg positions and the slot colours are all that was trained. For each square, the pegs set the odds of a marble landing in each colour. Adding up the votes is what one layer of a neural network does, a [perceptron](https://en.wikipedia.org/wiki/Perceptron), with the weights stored as places to bounce.

## How it was trained

Backpropagation doesn't work well through hundreds of bounces, so training is trial and error. Move one peg, drop the marbles again, and keep the change if the votes got better. The shipped board took 583,018 tries and seven minutes on two CPU cores.

Marbles are chaotic: a tiny nudge at the top can change where one lands. Every marble starts with a small random wobble, during training too. The wobble is redrawn often, because the first boards learned to rely on exact bounces and fell apart on the next drop.

## How good is it?

```
$ node score.mjs
7082 of 8000 right: 88.5%

rows: what was drawn, columns: what the marbles said
              ice cream       fish      house   umbrella
ice cream          1699         12         44        245
fish                  3       1918         48         31
house                58        128       1749         65
umbrella            170         44         70       1716
```

What changes the score:

| Board | Right |
|---|---|
| Trained pegs | 88.5% |
| Trained pegs, three times the wobble at the start (`--shaky 3`) | 87.0% |
| Trained pegs, marbles also knock into each other (`--bump`, 800 doodles) | 29.5% |
| Pegs before training | 12.7% |

The third row is the weak spot: when marbles fall together and collide, the answer is lost. Dropped one at a time they can't collide, and the score is the 88.5% above. Before training, the board does worse than guessing because marbles fall almost straight down into slots coloured in a fixed order.

An ordinary linear classifier on the same 12×12 grids gets 94.5% on the same doodles, so the marbles lose about six points to the bouncing.

## What it can't do

- It always answers with one of its four things, even if you draw a dog.
- Marbles bounce off pegs and walls but pass by each other. The table above shows what happens when they collide.
- It is a simulation. Nobody has built this board out of wood yet, and real marbles roll, spin and wobble in ways this one leaves out.

## Train your own

```
mkdir data
for k in "ice cream" fish house umbrella; do
  curl -r 0-9000000 -o "data/${k// /_}.ndjson" "https://storage.googleapis.com/quickdraw_dataset/full/simplified/${k// /%20}.ndjson"
done
node train/make-grids.mjs data grids.bin
gcc -O3 -march=native -ffp-contract=off -fopenmp train/train.c -o trainer -lm
OMP_NUM_THREADS=2 ./trainer grids.bin 9000 10000 420 3 board.txt
TRIES=1000000 node train/make-data.mjs data board.txt board.txt.snap 14
node src/build.mjs
```

Set `TRIES` to the number on the trainer's last line, and the final number to how many `board.txt.snap` files it wrote. Training runs against the clock, so your board will differ a little from this one. To teach it other things, change the names in `train/make-grids.mjs`, `train/make-data.mjs`, `src/app.mjs` and `score.mjs`.

## Credits

Doodles come from the [Quick, Draw! dataset](https://github.com/googlecreativelab/quickdraw-dataset), made available by Google under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). `test-doodles.bin` and `src/data.mjs` contain some of them, converted to grids or packed. The font is Fredoka, under the SIL Open Font License.

The code is MIT licensed.
