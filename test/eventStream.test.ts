/*
    Copyright (C) 2026 Florian MAZEN

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as
    published by the Free Software Foundation, either version 3 of the
    License, or (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.

    You should have received a copy of the GNU Affero General Public License
    along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {
  EventStreamParser,
  EventStreamRefused,
  jitteredDelay,
  streamEvents,
  type StreamEvent,
} from '../src/utils/eventStream.ts'

function parse(...pieces: string[]): StreamEvent[] {
  const events: StreamEvent[] = []
  const parser = new EventStreamParser((event) => events.push(event))
  for (const piece of pieces) parser.push(piece)
  return events
}

test('an event is cut at the empty line, with its name and its data', () => {
  assert.deepEqual(parse('event:agents\ndata:[{"name":"Shack"}]\n\n'), [{event: 'agents', data: '[{"name":"Shack"}]'}])
})

test('the data lines are joined, and the first space of a value is dropped', () => {
  assert.deepEqual(parse('data: one\ndata:  two\n\n'), [{event: 'message', data: 'one\n two'}])
})

test('comments, such as the keepalive of the server, are not events', () => {
  assert.deepEqual(parse(':keepalive\n\n:keepalive\n\nevent:agents\ndata:[]\n\n'), [{event: 'agents', data: '[]'}])
})

test('an event cut in any pieces, CRLF and CR included, gives the same event', () => {
  const text = 'event:agents\r\ndata:[1,\r\ndata:2]\r\rid:7\n\n'
  const expected = parse(text)
  assert.deepEqual(expected, [{event: 'agents', data: '[1,\n2]'}, ])
  for (let cut = 1; cut < text.length; cut++) {
    assert.deepEqual(parse(text.slice(0, cut), text.slice(cut)), expected, `cut at ${cut}`)
  }
  assert.deepEqual(parse(...text.split('')), expected)
})

test('an event without data is not dispatched, and the name does not leak to the next one', () => {
  assert.deepEqual(parse('event:lost\n\ndata:x\n\n'), [{event: 'message', data: 'x'}])
})

test('the id is kept', () => {
  assert.deepEqual(parse('id: 42\ndata:x\n\n'), [{event: 'message', data: 'x', id: '42'}])
})

test('an event not ended by its empty line is not dispatched yet', () => {
  assert.deepEqual(parse('event:agents\ndata:[]\n'), [])
})

test('a retry delay is drawn below itself, by half of it and by 10 s at most', () => {
  assert.equal(jitteredDelay(1000, 0), 500)
  assert.equal(jitteredDelay(1000, 0.999), 999.5)
  assert.equal(jitteredDelay(30_000, 0), 20_000)
  assert.equal(jitteredDelay(30_000, 5), 30_000)
})

/** A response whose body gives the pieces, then ends. */
function streamResponse(pieces: string[], status = 200, type = 'text/event-stream'): Response {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of pieces) controller.enqueue(encoder.encode(piece))
      controller.close()
    },
  })
  return new Response(body, {status, headers: {'Content-Type': type}})
}

interface Run {
  events: StreamEvent[]
  delays: number[]
  authorizations: (string | null)[]
  done: Promise<void>
}

/** Runs the stream on the given responses, one per connection; aborts after the last one. */
/** Each connection lasts \`lastsMs\` on a fake clock. */
function run(responses: (() => Response)[], tokens: string[] = ['t1', 't2', 't3', 't4', 't5'], lastsMs = 60_000): Run {
  const controller = new AbortController()
  const result: Run = {events: [], delays: [], authorizations: [], done: Promise.resolve()}
  let connection = 0
  let token = 0
  let clock = 0
  result.done = streamEvents({
    url: 'https://signaling.example.org/agent/online',
    signal: controller.signal,
    headers: () => Promise.resolve({Authorization: `Bearer ${tokens[token++]}`}),
    onEvent: (event) => result.events.push(event),
    random: () => 0,
    now: () => clock,
    fetch: (_input, init) => {
      clock += lastsMs
      result.authorizations.push(new Headers(init?.headers).get('Authorization'))
      const response = responses[connection++]
      if (!response) {
        controller.abort()
        return Promise.reject(new DOMException('aborted', 'AbortError'))
      }
      return Promise.resolve(response())
    },
    sleep: (ms) => {
      result.delays.push(ms)
      return Promise.resolve()
    },
  })
  return result
}

test('the events of the stream are delivered, and the stream connects again when it ends', async () => {
  const result = run([
    () => streamResponse(['event:agents\ndata:[]\n\n']),
    () => streamResponse([':keepalive\n\nevent:agents\ndata:[{"name":"Shack"}]\n\n']),
  ])
  await result.done
  assert.deepEqual(result.events.map((event) => event.data), ['[]', '[{"name":"Shack"}]'])
})

test('each connection asks for the headers again, so that it gets a fresh token', async () => {
  const result = run([() => streamResponse(['data:x\n\n']), () => streamResponse(['data:y\n\n'])])
  await result.done
  assert.deepEqual(result.authorizations, ['Bearer t1', 'Bearer t2', 'Bearer t3'])
})

test('the delays grow while the connections fail, and start over after one that delivered an event', async () => {
  const failing = () => streamResponse([], 502)
  const result = run([failing, failing, failing, () => streamResponse(['data:x\n\n']), failing])
  await result.done
  // 1 s, 2 s, 5 s drawn at their lowest (random 0), then 1 s again after the event
  assert.deepEqual(result.delays, [500, 1000, 2500, 500, 1000])
})

test('a stream that ends at once does not start the delays over, even when it delivered events', async () => {
  // An older server answers the list as a stream of plain events and ends it at once
  const quick = () => streamResponse(['data:{"name":"Shack"}\n\n'])
  const result = run([quick, quick, quick], undefined, 10)
  await result.done
  assert.deepEqual(result.delays, [500, 1000, 2500])
})

test('a stream refused for good stops without connecting again', async () => {
  const result = run([() => streamResponse([], 401), () => streamResponse(['data:x\n\n'])])
  await assert.rejects(result.done, (error) => error instanceof EventStreamRefused && error.status === 401)
  assert.equal(result.authorizations.length, 1)
  assert.deepEqual(result.events, [])
})

test('a server that answers JSON instead of a stream is retried, not read as a stream', async () => {
  const result = run([() => streamResponse(['[{"name":"Shack"}]'], 200, 'application/json')])
  await result.done
  assert.deepEqual(result.events, [])
  assert.equal(result.delays.length, 1)
})

test('an abort ends the stream without an error', async () => {
  const controller = new AbortController()
  const done = streamEvents({
    url: 'https://signaling.example.org/agent/online',
    signal: controller.signal,
    headers: () => Promise.resolve({}),
    onEvent: () => controller.abort(),
    fetch: () => Promise.resolve(streamResponse(['data:x\n\n'])),
  })
  await done
  assert.equal(controller.signal.aborted, true)
})
