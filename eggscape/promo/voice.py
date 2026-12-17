# Makes the spoken lines with Kokoro, a text-to-speech model that runs on this machine (an AI voice, not a person).
# usage: python3 voice.py [key ...]     no keys = every line in voice-lines.json
# needs: pip install kokoro-onnx soundfile, and the two Kokoro v1.0 model files in KOKORO_DIR (default ./tts):
#        kokoro-v1.0.onnx and voices-v1.0.bin
import sys, os, json, soundfile as sf
from kokoro_onnx import Kokoro
here = os.path.dirname(os.path.abspath(__file__))
tts = os.environ.get("KOKORO_DIR", os.path.join(here, "tts"))
out = os.path.join(os.environ.get("PROMO_WORK", os.path.join(here, "work")), "vo")
os.makedirs(out, exist_ok=True)
lines = json.load(open(os.path.join(here, "voice-lines.json")))
k = Kokoro(os.path.join(tts, "kokoro-v1.0.onnx"), os.path.join(tts, "voices-v1.0.bin"))
for key in (sys.argv[1:] or lines.keys()):
    samples, sr = k.create(lines[key], voice="af_heart", speed=1.08, lang="en-us")
    sf.write(os.path.join(out, key + ".wav"), samples, sr)
    print(key, round(len(samples) / sr, 2), "s")
