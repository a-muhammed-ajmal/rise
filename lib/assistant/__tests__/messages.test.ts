import { describe, expect, it } from "vitest";
import {
  chatRequestBody,
  messagesToJson,
  plainResult,
  storedMessages,
  type Message,
} from "../messages";

const message = (id: number): Message => ({ id: String(id), role: "user", content: `m${id}` });

const full: Message = {
  id: "a",
  role: "assistant",
  content: "Done",
  toolResults: [{ tool: "log_expense", message: "Logged", success: true, context: "id=1" }],
  attachments: [
    {
      id: "f",
      storage_path: "u/s/receipt.jpg",
      filename: "receipt.jpg",
      mime_type: "image/jpeg",
      size_bytes: 10,
      category: "image",
      extracted_text: undefined,
    },
  ],
};

describe("plainResult", () => {
  it("drops ids and tool names, which mean nothing to a person", () => {
    expect(
      plainResult(
        'Deleted task: "Call the bank" (id 1b24f317-e0f8-409b-8212-b898452dc0d7). Undo with restore_record.',
      ),
    ).toBe('Deleted task: "Call the bank". You can restore it from the recycle bin.');
  });

  it("leaves other text alone", () => {
    expect(plainResult("Logged AED 30 (lunch).")).toBe("Logged AED 30 (lunch).");
  });
});

describe("messages", () => {
  it("reads back what it saved", () => {
    const saved = JSON.parse(JSON.stringify(messagesToJson([full, message(1)])));
    expect(storedMessages({ id: "c", messages: saved })).toEqual([full, message(1)]);
  });

  it("leaves out fields that have no value, which a JSON column cannot hold", () => {
    expect(messagesToJson([{ ...message(1), attachments: undefined }])).toStrictEqual([
      { id: "1", role: "user", content: "m1" },
    ]);
  });

  it("starts empty when a saved chat cannot be read", () => {
    expect(storedMessages({ id: "c", messages: [{ role: "robot" }] })).toEqual([]);
    expect(storedMessages(null)).toEqual([]);
  });

  it("sends the latest 40 messages and says how many came before", () => {
    const body = chatRequestBody(Array.from({ length: 45 }, (_, index) => message(index)));
    expect(body.historyOffset).toBe(5);
    expect(body.messages).toHaveLength(40);
    expect(body.messages[0].content).toBe("m5");
  });

  it("sends what a tool returned, but not its wording", () => {
    expect(chatRequestBody([full]).messages[0].toolResults).toEqual([
      { tool: "log_expense", success: true, context: "id=1" },
    ]);
  });
});
