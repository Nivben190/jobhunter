import { describe, expect, it } from "vitest";
import { detectWorkplace, extractSkills, parseApplicants } from "./skills";

describe("extractSkills", () => {
  it("finds C# and .NET without confusing them with other words", () => {
    expect(extractSkills("Senior Backend Developer (C# or Java)")).toEqual(["C#", "Java"]);
    expect(extractSkills("Full Stack Developer (C#/.NET /React)")).toEqual(expect.arrayContaining(["C#", ".NET", "React"]));
    expect(extractSkills("We use JavaScript and Node.js")).toEqual(["Node.js", "JavaScript"]);
    expect(extractSkills("Experience with Java")).toEqual(["Java"]);
    expect(extractSkills("C++ | Unity | Software Development")).toEqual(["C++"]);
  });
  it("doesn't tag plain English words", () => {
    expect(extractSkills("We go fast and trust our team")).toEqual([]);
  });
});

describe("job page details", () => {
  it("parses LinkedIn applicant counts", () => {
    expect(parseApplicants("Tel Aviv District, Israel · 1 day ago · 26 applicants")).toBe(26);
    expect(parseApplicants("Tel Aviv District, Israel · 1 week ago · 38 people clicked apply")).toBe(38);
    expect(parseApplicants("Over 100 applicants")).toBe(100);
    expect(parseApplicants("1 day ago")).toBeNull();
  });
  it("detects workplace type", () => {
    expect(detectWorkplace("Tel Aviv-Yafo (Hybrid)")).toBe("Hybrid");
    expect(detectWorkplace("Givatayim (On-site)")).toBe("On-site");
    expect(detectWorkplace("Remote, Israel")).toBe("Remote");
    expect(detectWorkplace("Herzliya")).toBeNull();
  });
});
