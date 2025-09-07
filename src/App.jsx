import { useEffect, useState, useRef } from 'react';
import Gun from 'gun';
import SimplePeer from 'simple-peer';
import SEA from 'gun/sea';
import './App.css';

// Simple AI smart reply function
function getSmartReply(text) {
  if (!text) return '';
  const lower = text.toLowerCase();
  if (lower.includes('hello') || lower.includes('hi')) return 'Hi! How are you?';
  if (lower.includes('bye')) return 'Goodbye! Take care.';
  if (lower.includes('love')) return 'Sending love to you!';
  if (lower.includes('thanks')) return 'You’re welcome!';
  if (lower.includes('where')) return 'I am here for you!';
  return '😊';
}

// Simple AI translation (placeholder)
function translateToEnglish(text) {
  // In production, use a free API like LibreTranslate or Google Translate
  // Here, just return the original text for demo
  return text;
}

// Simple spam detection
function isSpam(text) {
  const spamWords = ['spam', 'buy now', 'click here', 'free money'];
  return spamWords.some(word => text.toLowerCase().includes(word));
}

function App() {
  // Offline messaging
  const [offlineQueue, setOfflineQueue] = useState([]);
  useEffect(() => {
    const sendQueued = async () => {
      if (navigator.onLine && offlineQueue.length > 0 && userKeys) {
        for (const msg of offlineQueue) {
          const chat = gun.current.get('global-chat');
          const encrypted = await SEA.encrypt(msg, userKeys);
          chat.set({ encrypted });
        }
        setOfflineQueue([]);
      }
    };
    window.addEventListener('online', sendQueued);
    return () => window.removeEventListener('online', sendQueued);
  }, [offlineQueue, userKeys]);
  const gun = useRef(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [username, setUsername] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [media, setMedia] = useState(null);
  const [mediaType, setMediaType] = useState("");
  // WebRTC states
  const [peer, setPeer] = useState(null);
  const [stream, setStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [callActive, setCallActive] = useState(false);
  const [callSignal, setCallSignal] = useState(null);
  const [calling, setCalling] = useState(false);
  const localVideoRef = useRef();
  const remoteVideoRef = useRef();
  // Encryption keys
  const [userKeys, setUserKeys] = useState(null);
  const [smartReply, setSmartReply] = useState('');

  useEffect(() => {
    gun.current = Gun();
    const chat = gun.current.get('global-chat');
    chat.map().on(async (msg, id) => {
      if (!msg || !msg.encrypted) return;
      try {
        const decrypted = await SEA.decrypt(msg.encrypted, userKeys ? userKeys : undefined);
        if (!decrypted) return;
        setMessages(prev => {
          if (prev.find(m => m.id === id)) return prev;
          return [...prev, { id, ...decrypted }];
        });
      } catch (e) {}
    });
    // Listen for call signals
    gun.current.get('calls').on((data, key) => {
      if (data && data.to === username && data.signal) {
        setCallSignal(data.signal);
      }
    });
    return () => gun.current.off();
  }, [username, userKeys]);
  // Start a call (video/audio)
  const startCall = async (targetUser, video = true) => {
    setCalling(true);
    const mediaStream = await navigator.mediaDevices.getUserMedia({ video, audio: true });
    setStream(mediaStream);
    const p = new SimplePeer({ initiator: true, trickle: false, stream: mediaStream });
    setPeer(p);
    p.on('signal', signal => {
      gun.current.get('calls').set({ from: username, to: targetUser, signal });
    });
    p.on('stream', remote => {
      setRemoteStream(remote);
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remote;
    });
    setCallActive(true);
  };

  // Answer a call
  useEffect(() => {
    if (callSignal && !peer) {
      (async () => {
        const mediaStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        setStream(mediaStream);
        const p = new SimplePeer({ initiator: false, trickle: false, stream: mediaStream });
        setPeer(p);
        p.signal(callSignal);
        p.on('stream', remote => {
          setRemoteStream(remote);
          if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remote;
        });
        setCallActive(true);
      })();
    }
    // eslint-disable-next-line
  }, [callSignal]);

  useEffect(() => {
    if (localVideoRef.current && stream) {
      localVideoRef.current.srcObject = stream;
    }
  }, [stream]);

  useEffect(() => {
    setSmartReply(getSmartReply(text));
  }, [text]);

  const sendMessage = async () => {
    if (!text || !username || !loggedIn || !userKeys) return;
    const msg = { user: username, text, time: Date.now(), media: null };
    if (navigator.onLine) {
      const chat = gun.current.get('global-chat');
      const encrypted = await SEA.encrypt(msg, userKeys);
      chat.set({ encrypted });
    } else {
      setOfflineQueue(q => [...q, msg]);
    }
    setText("");
  };

  const sendMedia = () => {
    if (!media || !username || !loggedIn || !userKeys) return;
    const reader = new FileReader();
    reader.onload = async function(e) {
      const msg = { user: username, text: mediaType + " sent", time: Date.now(), media: e.target.result, mediaType };
      if (navigator.onLine) {
        const chat = gun.current.get('global-chat');
        const encrypted = await SEA.encrypt(msg, userKeys);
        chat.set({ encrypted });
      } else {
        setOfflineQueue(q => [...q, msg]);
      }
      setMedia(null);
      setMediaType("");
    };
    reader.readAsDataURL(media);
  };

  if (!loggedIn) {
    return (
      <div className="app-container">
        <h1>Login to Nepali Chat</h1>
        <div className="username-input">
          <input
            type="text"
            placeholder="Enter your name..."
            value={username}
            onChange={e => setUsername(e.target.value)}
            aria-label="Enter your name"
          />
          <button onClick={async () => {
            if (username) {
              setLoggedIn(true);
              const keys = await SEA.pair();
              setUserKeys(keys);
            }
          }}>Login</button>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      <h1>Global Nepali Chat</h1>
      <div className="chat-box">
        {messages.sort((a, b) => a.time - b.time).map(msg => (
          isSpam(msg.text) ? null : (
            <div key={msg.id} className="chat-message">
              <strong>{msg.user}:</strong> {translateToEnglish(msg.text)}
              {msg.media && msg.mediaType === 'image' && (
                <div><img src={msg.media} alt="sent" style={{maxWidth:'200px',marginTop:'8px'}} /></div>
              )}
              {msg.media && msg.mediaType === 'audio' && (
                <div><audio controls src={msg.media} style={{marginTop:'8px'}} /></div>
              )}
              {msg.media && msg.mediaType === 'gif' && (
                <div><img src={msg.media} alt="gif" style={{maxWidth:'200px',marginTop:'8px'}} /></div>
              )}
            </div>
          )
        ))}
      </div>
      <div className="chat-input">
        <input
          type="text"
          placeholder="Type a message..."
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && sendMessage()}
        />
        <button onClick={sendMessage}>Send</button>
      </div>
      {smartReply && (
        <div style={{marginTop:'8px',fontSize:'0.95em',color:'#007bff'}}>
          Smart Reply: <button style={{marginLeft:'8px'}} onClick={() => setText(smartReply)}>{smartReply}</button>
        </div>
      )}
      <div className="media-input" style={{marginTop:'12px'}}>
        <input
          type="file"
          accept="image/*,audio/*,.gif"
          onChange={e => {
            setMedia(e.target.files[0]);
            if (e.target.files[0]) {
              if (e.target.files[0].type.startsWith('image/gif')) setMediaType('gif');
              else if (e.target.files[0].type.startsWith('image/')) setMediaType('image');
              else if (e.target.files[0].type.startsWith('audio/')) setMediaType('audio');
              else setMediaType('');
            }
          }}
        />
        <button onClick={sendMedia} disabled={!media}>Send Media</button>
      </div>
      <div className="call-section" style={{marginTop:'16px'}}>
        <h3>Start a Call</h3>
        <input type="text" placeholder="Enter username to call" id="callUser" />
        <button onClick={() => {
          const target = document.getElementById('callUser').value;
          if (target && target !== username) startCall(target, true);
        }}>Video Call</button>
        <button onClick={() => {
          const target = document.getElementById('callUser').value;
          if (target && target !== username) startCall(target, false);
        }}>Audio Call</button>
      </div>
      {callActive && (
        <div className="video-section" style={{marginTop:'16px'}}>
          <h3>Call in Progress</h3>
          <div style={{display:'flex',gap:'16px'}}>
            <div>
              <video ref={localVideoRef} autoPlay muted playsInline style={{width:'200px',borderRadius:'8px',background:'#222'}} />
              <div style={{textAlign:'center'}}>You</div>
            </div>
            <div>
              <video ref={remoteVideoRef} autoPlay playsInline style={{width:'200px',borderRadius:'8px',background:'#222'}} />
              <div style={{textAlign:'center'}}>Remote</div>
            </div>
          </div>
        </div>
      )}
      <div style={{marginTop:'16px',fontSize:'0.9em',color:'#888'}}>Logged in as <strong>{username}</strong></div>
    </div>
  );
}

export default App
