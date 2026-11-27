import sys
import json
import struct
import subprocess

# Read message from Chrome extension via stdin
raw_length = sys.stdin.buffer.read(4)
message_length = struct.unpack('@I', raw_length)[0]
message = json.loads(sys.stdin.buffer.read(message_length).decode('utf-8'))

url = message.get('url')
if url:
    # Executes chrome.exe with target URL and custom flags
    subprocess.Popen([r"C:\Program Files\Google\Chrome\Application\chrome.exe", "--new-window", url])