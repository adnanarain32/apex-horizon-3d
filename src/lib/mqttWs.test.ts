import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConnectPacket,
  buildPublishPacket,
  buildSubscribePacket,
  decodeRemainingLength,
  encodeRemainingLength,
  parseMqttPackets,
} from './mqttWs.ts';

describe('mqttWs packet codec', () => {
  it('encodes and decodes single- and multi-byte remaining lengths', () => {
    for (const val of [0, 1, 127, 128, 16383, 16384, 65535]) {
      const bytes = Uint8Array.from(encodeRemainingLength(val));
      const decoded = decodeRemainingLength(bytes, 0);
      assert.ok(decoded);
      assert.equal(decoded.length, val);
      assert.equal(decoded.bytesRead, bytes.length);
    }
  });

  it('builds a valid MQTT 3.1.1 CONNECT packet with optional Last Will', () => {
    const pkt = buildConnectPacket({
      clientId: 'ah3d_test1',
      keepAliveSec: 25,
      willTopic: 'apexh3d/v1/r/ABC123/b',
      willPayload: '{"type":"room:left"}',
    });
    assert.equal(pkt[0], 0x10);
    // Protocol name "MQTT" + level 4 + CleanSession|Will (0x06)
    const decodedRem = decodeRemainingLength(pkt, 1);
    assert.ok(decodedRem);
    const bodyStart = 1 + decodedRem.bytesRead;
    assert.equal(pkt[bodyStart], 0x00);
    assert.equal(pkt[bodyStart + 1], 0x04);
    assert.equal(String.fromCharCode(...pkt.slice(bodyStart + 2, bodyStart + 6)), 'MQTT');
    assert.equal(pkt[bodyStart + 6], 0x04);
    assert.equal(pkt[bodyStart + 7], 0x06);
  });

  it('parses PUBLISH packets including split frames and concatenated packets', () => {
    const p1 = buildPublishPacket('apexh3d/v1/r/XYZ999/t', '{"x":12.5,"z":-4.2}');
    const p2 = buildPublishPacket('apexh3d/v1/r/XYZ999/b', '{"type":"room:state","ok":true}');
    const connack = new Uint8Array([0x20, 0x02, 0x00, 0x00]);
    const suback = new Uint8Array([0x90, 0x04, 0x00, 0x07, 0x00, 0x00]);

    const combined = new Uint8Array(connack.length + suback.length + p1.length + p2.length);
    let offset = 0;
    for (const part of [connack, suback, p1, p2]) {
      combined.set(part, offset);
      offset += part.length;
    }

    // Feed first 15 bytes (partial), then remainder
    const firstPass = parseMqttPackets(combined.subarray(0, 15));
    assert.equal(firstPass.packets.length, 2); // connack + suback complete, p1 incomplete

    const secondInput = new Uint8Array(firstPass.remaining.length + (combined.length - 15));
    secondInput.set(firstPass.remaining, 0);
    secondInput.set(combined.subarray(15), firstPass.remaining.length);

    const secondPass = parseMqttPackets(secondInput);
    assert.equal(secondPass.remaining.length, 0);
    assert.equal(secondPass.packets.length, 2);
    assert.equal(secondPass.packets[0].type, 'PUBLISH');
    if (secondPass.packets[0].type === 'PUBLISH') {
      assert.equal(secondPass.packets[0].topic, 'apexh3d/v1/r/XYZ999/t');
      assert.equal(secondPass.packets[0].payload, '{"x":12.5,"z":-4.2}');
    }
    assert.equal(secondPass.packets[1].type, 'PUBLISH');
    if (secondPass.packets[1].type === 'PUBLISH') {
      assert.equal(secondPass.packets[1].topic, 'apexh3d/v1/r/XYZ999/b');
      assert.equal(secondPass.packets[1].payload, '{"type":"room:state","ok":true}');
    }
  });

  it('builds SUBSCRIBE packet with QoS 0 topic filters', () => {
    const sub = buildSubscribePacket(42, ['a/b', 'c/d']);
    assert.equal(sub[0], 0x82);
    const rem = decodeRemainingLength(sub, 1);
    assert.ok(rem);
    const body = sub.subarray(1 + rem.bytesRead);
    assert.equal((body[0] << 8) | body[1], 42);
  });
});
