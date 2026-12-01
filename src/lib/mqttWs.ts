// Zero-dependency MQTT 3.1.1 over WebSocket client for browser-to-browser multiplayer

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export type MqttPacket =
  | { type: 'CONNACK'; sessionPresent: boolean; returnCode: number }
  | { type: 'PUBLISH'; topic: string; payload: string; qos: number; packetId?: number; retain: boolean }
  | { type: 'PUBACK'; packetId: number }
  | { type: 'SUBACK'; packetId: number; returnCodes: number[] }
  | { type: 'PINGRESP' };

export function encodeRemainingLength(length: number): number[] {
  const bytes: number[] = [];
  let x = length;
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) {
      encodedByte |= 128;
    }
    bytes.push(encodedByte);
  } while (x > 0);
  return bytes;
}

export function decodeRemainingLength(
  buffer: Uint8Array,
  offset: number
): { length: number; bytesRead: number } | null {
  let multiplier = 1;
  let value = 0;
  let bytesRead = 0;

  while (true) {
    if (offset + bytesRead >= buffer.length) return null;
    const encodedByte = buffer[offset + bytesRead];
    bytesRead += 1;
    value += (encodedByte & 127) * multiplier;
    if ((encodedByte & 128) === 0) {
      return { length: value, bytesRead };
    }
    if (bytesRead >= 4) {
      throw new Error('Malformed MQTT remaining length');
    }
    multiplier *= 128;
  }
}

export function encodeUtf8String(value: string): Uint8Array<ArrayBuffer> {
  const strBytes = textEncoder.encode(value);
  const out = new Uint8Array(new ArrayBuffer(2 + strBytes.length));
  out[0] = (strBytes.length >> 8) & 0xff;
  out[1] = strBytes.length & 0xff;
  out.set(strBytes, 2);
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function framePacket(headerByte: number, body: Uint8Array): Uint8Array<ArrayBuffer> {
  const remLen = encodeRemainingLength(body.length);
  const out = new Uint8Array(new ArrayBuffer(1 + remLen.length + body.length));
  out[0] = headerByte;
  for (let i = 0; i < remLen.length; i++) {
    out[1 + i] = remLen[i];
  }
  out.set(body, 1 + remLen.length);
  return out;
}

export interface MqttConnectOptions {
  clientId: string;
  keepAliveSec?: number;
  willTopic?: string;
  willPayload?: string;
}

export function buildConnectPacket(opts: MqttConnectOptions): Uint8Array<ArrayBuffer> {
  const keepAlive = opts.keepAliveSec ?? 25;
  const hasWill = Boolean(opts.willTopic && opts.willPayload !== undefined);

  // Protocol Name "MQTT", Level 4 (3.1.1)
  const protoName = encodeUtf8String('MQTT');
  const flags = 0x02 | (hasWill ? 0x04 : 0x00); // CleanSession | WillFlag (QoS 0, Retain 0)

  const headerAndFlags = new Uint8Array(protoName.length + 4);
  headerAndFlags.set(protoName, 0);
  headerAndFlags[protoName.length] = 0x04;
  headerAndFlags[protoName.length + 1] = flags;
  headerAndFlags[protoName.length + 2] = (keepAlive >> 8) & 0xff;
  headerAndFlags[protoName.length + 3] = keepAlive & 0xff;

  const payloadParts: Uint8Array[] = [encodeUtf8String(opts.clientId)];
  if (hasWill && opts.willTopic && opts.willPayload !== undefined) {
    payloadParts.push(encodeUtf8String(opts.willTopic));
    payloadParts.push(encodeUtf8String(opts.willPayload));
  }

  return framePacket(0x10, concatBytes([headerAndFlags, ...payloadParts]));
}

export function buildSubscribePacket(packetId: number, topics: string[]): Uint8Array<ArrayBuffer> {
  const pid = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const parts: Uint8Array[] = [pid];
  for (const topic of topics) {
    parts.push(encodeUtf8String(topic));
    parts.push(new Uint8Array([0x00])); // Requested QoS 0
  }
  return framePacket(0x82, concatBytes(parts));
}

export function buildPublishPacket(
  topic: string,
  payload: string,
  retain = false
): Uint8Array<ArrayBuffer> {
  const topicBytes = encodeUtf8String(topic);
  const payloadBytes = textEncoder.encode(payload);
  const headerByte = 0x30 | (retain ? 0x01 : 0x00);
  return framePacket(headerByte, concatBytes([topicBytes, payloadBytes]));
}

export function buildPubAckPacket(packetId: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new ArrayBuffer(4)).map((_, idx) =>
    idx === 0 ? 0x40 : idx === 1 ? 0x02 : idx === 2 ? (packetId >> 8) & 0xff : packetId & 0xff
  );
}

export function buildPingReqPacket(): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(2));
  out[0] = 0xc0;
  out[1] = 0x00;
  return out;
}

export function buildDisconnectPacket(): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(2));
  out[0] = 0xe0;
  out[1] = 0x00;
  return out;
}

export function parseMqttPackets(buffer: Uint8Array): {
  packets: MqttPacket[];
  remaining: Uint8Array<ArrayBuffer>;
} {
  const packets: MqttPacket[] = [];
  let offset = 0;

  while (offset < buffer.length) {
    const headerByte = buffer[offset];
    const rem = decodeRemainingLength(buffer, offset + 1);
    if (!rem) break;

    const totalPacketLen = 1 + rem.bytesRead + rem.length;
    if (offset + totalPacketLen > buffer.length) break;

    const bodyStart = offset + 1 + rem.bytesRead;
    const bodyEnd = bodyStart + rem.length;
    const body = buffer.subarray(bodyStart, bodyEnd);
    const packetType = (headerByte >> 4) & 0x0f;

    if (packetType === 2 && body.length >= 2) {
      packets.push({
        type: 'CONNACK',
        sessionPresent: (body[0] & 0x01) !== 0,
        returnCode: body[1],
      });
    } else if (packetType === 3 && body.length >= 2) {
      const qos = (headerByte >> 1) & 0x03;
      const retain = (headerByte & 0x01) !== 0;
      const topicLen = (body[0] << 8) | body[1];
      let cursor = 2 + topicLen;
      if (cursor <= body.length) {
        const topic = textDecoder.decode(body.subarray(2, cursor));
        let packetId: number | undefined;
        if (qos > 0 && cursor + 2 <= body.length) {
          packetId = (body[cursor] << 8) | body[cursor + 1];
          cursor += 2;
        }
        const payload = textDecoder.decode(body.subarray(cursor));
        packets.push({ type: 'PUBLISH', topic, payload, qos, packetId, retain });
      }
    } else if (packetType === 4 && body.length >= 2) {
      packets.push({ type: 'PUBACK', packetId: (body[0] << 8) | body[1] });
    } else if (packetType === 9 && body.length >= 2) {
      const packetId = (body[0] << 8) | body[1];
      const returnCodes = Array.from(body.subarray(2));
      packets.push({ type: 'SUBACK', packetId, returnCodes });
    } else if (packetType === 13) {
      packets.push({ type: 'PINGRESP' });
    }

    offset += totalPacketLen;
  }

  const remCopy = new Uint8Array(new ArrayBuffer(buffer.length - offset));
  remCopy.set(buffer.subarray(offset));
  return {
    packets,
    remaining: remCopy,
  };
}

export interface MqttWsHandlers {
  onMessage: (topic: string, payload: string) => void;
  onClose?: () => void;
}

export class MqttWsClient {
  private ws: WebSocket | null = null;
  private rxBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(0));
  private nextPacketId = 1;
  private pingTimer: number | null = null;
  private pendingSubacks = new Map<number, () => void>();
  private handlers: MqttWsHandlers;
  private closed = false;

  constructor(handlers: MqttWsHandlers) {
    this.handlers = handlers;
  }

  public connect(url: string, opts: MqttConnectOptions, timeoutMs = 4500): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finishErr = (msg: string) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.close(false);
        reject(new Error(msg));
      };

      const timer = window.setTimeout(() => {
        finishErr(`Timeout connecting to ${url}`);
      }, timeoutMs);

      try {
        const ws = new WebSocket(url, 'mqtt');
        ws.binaryType = 'arraybuffer';
        this.ws = ws;

        ws.onopen = () => {
          if (this.closed || this.ws !== ws) return;
          ws.send(buildConnectPacket(opts));
        };

        ws.onmessage = (ev) => {
          if (this.closed || this.ws !== ws) return;
          const chunk =
            ev.data instanceof ArrayBuffer
              ? new Uint8Array(ev.data)
              : textEncoder.encode(String(ev.data));
          this.rxBuffer = concatBytes([this.rxBuffer, chunk]);
          const { packets, remaining } = parseMqttPackets(this.rxBuffer);
          this.rxBuffer = remaining;

          for (const pkt of packets) {
            if (pkt.type === 'CONNACK') {
              if (!settled) {
                window.clearTimeout(timer);
                if (pkt.returnCode === 0) {
                  settled = true;
                  this.startPingLoop();
                  resolve();
                } else {
                  finishErr(`Broker rejected connection (code ${pkt.returnCode})`);
                }
              }
            } else if (pkt.type === 'SUBACK') {
              const resolver = this.pendingSubacks.get(pkt.packetId);
              if (resolver) {
                this.pendingSubacks.delete(pkt.packetId);
                resolver();
              }
            } else if (pkt.type === 'PUBLISH') {
              if (pkt.qos === 1 && pkt.packetId !== undefined && ws.readyState === WebSocket.OPEN) {
                ws.send(buildPubAckPacket(pkt.packetId));
              }
              this.handlers.onMessage(pkt.topic, pkt.payload);
            }
          }
        };

        ws.onerror = () => {
          if (!settled) {
            finishErr(`WebSocket error on ${url}`);
          }
        };

        ws.onclose = () => {
          this.stopPingLoop();
          if (!settled) {
            finishErr(`Connection closed on ${url}`);
            return;
          }
          if (!this.closed) {
            this.closed = true;
            this.handlers.onClose?.();
          }
        };
      } catch (err) {
        finishErr(err instanceof Error ? err.message : 'Failed to open WebSocket');
      }
    });
  }

  private startPingLoop() {
    this.stopPingLoop();
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(buildPingReqPacket());
        } catch {
          // ignore
        }
      }
    }, 20000);
  }

  private stopPingLoop() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public subscribe(topics: string[], timeoutMs = 3000): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('Not connected'));
    }
    const packetId = this.nextPacketId;
    this.nextPacketId = (this.nextPacketId % 65535) + 1;

    return new Promise((resolve) => {
      const t = window.setTimeout(() => {
        this.pendingSubacks.delete(packetId);
        resolve();
      }, timeoutMs);
      this.pendingSubacks.set(packetId, () => {
        window.clearTimeout(t);
        resolve();
      });
      this.ws?.send(buildSubscribePacket(packetId, topics));
    });
  }

  public publish(topic: string, payload: string, retain = false): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(buildPublishPacket(topic, payload, retain));
      return true;
    } catch {
      return false;
    }
  }

  public isOpen(): boolean {
    return !this.closed && this.ws?.readyState === WebSocket.OPEN;
  }

  public close(graceful = true) {
    if (this.closed) return;
    this.closed = true;
    this.stopPingLoop();
    this.pendingSubacks.clear();
    if (this.ws) {
      try {
        if (graceful && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(buildDisconnectPacket());
        }
      } catch {
        // ignore
      }
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
