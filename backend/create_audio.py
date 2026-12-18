
import wave
import math
import struct

filename = "tacit_audio_test.wav"
sample_rate = 16000
duration = 3
frequency = 440

with wave.open(filename, "w") as audio:
    audio.setnchannels(1)
    audio.setsampwidth(2)
    audio.setframerate(sample_rate)

    frames = bytearray()

    for i in range(sample_rate * duration):
        value = int(
            8000 * math.sin(
                2 * math.pi * frequency * i / sample_rate
            )
        )
        frames.extend(struct.pack("<h", value))

    audio.writeframes(frames)

print("Audio file created successfully!")
