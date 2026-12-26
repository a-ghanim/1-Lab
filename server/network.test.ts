import { test } from "node:test";
import assert from "node:assert/strict";
import { networkKey } from "./network.ts";

test("IPv4 stays whole, also when it arrives written as IPv6", () => {
  assert.equal(networkKey("192.0.2.1"), "192.0.2.1");
  assert.equal(networkKey("::ffff:192.0.2.1"), "192.0.2.1");
  assert.equal(networkKey("::ffff:102:304"), "1.2.3.4");
  assert.equal(networkKey("::FFFF:0102:0304"), "1.2.3.4");
  assert.equal(networkKey("0:0:0:0:0:ffff:c000:201"), "192.0.2.1");
});

test("IPv6 is counted by its first four groups, however it is written", () => {
  const block = "2001:db8:1:2::/64";
  assert.equal(networkKey("2001:db8:1:2:3:4:5:6"), block);
  assert.equal(networkKey("2001:0DB8:0001:0002:ffff:ffff:ffff:ffff"), block);
  assert.equal(networkKey("2001:db8:1:2::1%eth0"), block);
  assert.equal(networkKey("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(networkKey("::1"), "0:0:0:0::/64");
  assert.equal(networkKey("64:ff9b::192.0.2.1"), "64:ff9b:0:0::/64");
});

test("what is not an address is left as it is, never turned into NaN", () => {
  for (const text of ["local", "", "not:an:address", "1:2:3", "1::2::3", "g::1", "12345::1"]) {
    assert.equal(networkKey(text), text);
  }
});
