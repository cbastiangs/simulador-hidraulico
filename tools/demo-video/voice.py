"""The voice of the demo video: one file per line of script.json, for each voice.

Kokoro-82M (Apache 2.0) runs on this computer; nothing is sent anywhere. A
person's own recording replaces it: put <line>.wav in <out>/<voice>/ and leave
that voice out of this run.

  python voice.py MODEL_DIR OUT_DIR
"""
import json, pathlib, sys
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

models, out = map(pathlib.Path, sys.argv[1:3])
script = json.loads((pathlib.Path(__file__).parent / "script.json").read_text())
kokoro = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))
for name, voice in script["voices"].items():
    (out / name).mkdir(parents=True, exist_ok=True)
    for line in script["lines"]:
        # es-419: Latin American, with s for z and c.
        audio, rate = kokoro.create(line["say"], voice=voice, speed=script["speed"], lang="es-419")
        loud = np.flatnonzero(np.abs(audio) > 0.01)
        audio = audio[max(0, loud[0] - rate // 50): loud[-1] + rate // 12]
        sf.write(out / name / f"{line['id']}.wav", audio, rate)
        print(name, line["id"], round(len(audio) / rate, 2))
