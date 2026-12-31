import { describe, expect, it } from "vitest";
import { helpTopics, searchHelp } from "./help";
import { HELP_ARTICLES, TUTORIALS } from "./tutorials";

const topics = helpTopics(HELP_ARTICLES, TUTORIALS);

describe("ajuda", () => {
  it("cada assunto tem um endereço próprio", () => {
    expect(new Set(topics.map((t) => t.id)).size).toBe(topics.length);
    expect(topics.map((t) => t.id)).toEqual(expect.arrayContaining(["brapi", "gemini", "tela-finances-cards"]));
  });
  it("acha sem acento e traz primeiro o que tem a palavra no título", () => {
    expect(searchHelp(topics, "cartao")[0].title).toMatch(/cart/i);
    expect(searchHelp(topics, "verificacao etapas")[0].id).toBe("seguranca");
    expect(searchHelp(topics, "xyzzy")).toEqual([]);
  });
});
