import { readPreferences, writePreferences, type StorageLike } from "./preferences";

const memory = (initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } => {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
};

describe("readPreferences / writePreferences", () => {
  it("round-trips the hidden locations", () => {
    const storage = memory();
    writePreferences(storage, { hiddenLocationIds: ["L1", "L2"] });
    expect(readPreferences(storage)).toEqual({ hiddenLocationIds: ["L1", "L2"] });
  });
  it("returns empty preferences when nothing is stored, storage is missing, or the data is junk", () => {
    expect(readPreferences(memory())).toEqual({});
    expect(readPreferences(undefined)).toEqual({});
    expect(readPreferences(memory({ "choco-track:prefs": "{nope" }))).toEqual({});
    expect(readPreferences(memory({ "choco-track:prefs": "[]" }))).toEqual({});
  });
  it("ignores fields older versions saved (location, kit and collection choices)", () => {
    const old = memory({ "choco-track:prefs": '{"locationId":"L1","kitId":"K","collectionId":"C","hiddenLocationIds":["L2"]}' });
    expect(readPreferences(old)).toEqual({ hiddenLocationIds: ["L2"] });
    expect(readPreferences(memory({ "choco-track:prefs": '{"kitId":"K"}' }))).toEqual({});
  });
  it("drops the old fields at the next write", () => {
    const old = memory({ "choco-track:prefs": '{"kitId":"K","hiddenLocationIds":["L2"]}' });
    writePreferences(old, { hiddenLocationIds: ["L3"] });
    expect(JSON.parse(old.data["choco-track:prefs"] as string)).toEqual({ hiddenLocationIds: ["L3"] });
  });
  it("survives storage that throws (private mode, blocked cookies)", () => {
    const broken: StorageLike = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(readPreferences(broken)).toEqual({});
    expect(() => writePreferences(broken, { hiddenLocationIds: [] })).not.toThrow();
  });
  it("ignores a malformed list and non-string ids", () => {
    const s = memory();
    s.setItem("choco-track:prefs", JSON.stringify({ hiddenLocationIds: "L1" }));
    expect(readPreferences(s)).toEqual({});
    s.setItem("choco-track:prefs", JSON.stringify({ hiddenLocationIds: ["L1", 5] }));
    expect(readPreferences(s)).toEqual({ hiddenLocationIds: ["L1"] });
  });
});
