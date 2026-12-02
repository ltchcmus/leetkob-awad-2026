import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateHardRules } from "../src/checker/hard-rules.ts";
type Case = readonly [string, string, string, "pass" | "violation" | "safe"];
const cases: Case[] = [
  ["line comment", "// std::sort(a,b);", "std::sort", "pass"],
  ["block comment", "/* std::sort(a,b); */", "std::sort", "pass"],
  ["string literal", 'const char* x="std::sort(a,b);";', "std::sort", "pass"],
  [
    "escaped quote",
    String.raw`const char* x="\" std::sort(a,b);";`,
    "std::sort",
    "pass",
  ],
  ["raw literal", 'auto x=R"(std::sort(a,b);)";', "std::sort", "pass"],
  [
    "raw custom delimiter",
    'auto x=R"xyz(std::sort(a,b);)xyz";',
    "std::sort",
    "pass",
  ],
  [
    "raw multiline",
    'auto x=R"(hello\nstd::sort(a,b);\n)";',
    "std::sort",
    "pass",
  ],
  ["character literal", "char x='s';", "std::sort", "pass"],
  ["UTF8 comment", "// sắp xếp std::sort\nint main(){}", "std::sort", "pass"],
  [
    "prefix collision",
    "int std_sort(); void f(){std_sort();}",
    "std::sort",
    "pass",
  ],
  ["suffix collision", "void f(){std::sort_custom();}", "std::sort", "pass"],
  [
    "separated qualification",
    "void f(){std :: sort(a,b);}",
    "std::sort",
    "violation",
  ],
  [
    "CRLF coordinate",
    "// note\r\nvoid f(){std::sort(a,b);}\r\n",
    "std::sort",
    "violation",
  ],
  [
    "comment before call",
    "void f(){/* note */std::sort(a,b);}",
    "std::sort",
    "violation",
  ],
  [
    "comment in qualification",
    "void f(){std/*note*/::sort(a,b);}",
    "std::sort",
    "violation",
  ],
  [
    "tab indentation",
    "void f(){\n\tstd::sort(a,b);\n}",
    "std::sort",
    "violation",
  ],
  [
    "nested argument",
    "void f(){consume(std::sort(a,b));}",
    "std::sort",
    "violation",
  ],
  ["global qualifier", "void f(){::std::sort(a,b);}", "std::sort", "violation"],
  [
    "namespace alias",
    "namespace library=std; void f(){library::sort(a,b);}",
    "std::sort",
    "violation",
  ],
  [
    "using function",
    "using std::sort; void f(){sort(a,b);}",
    "std::sort",
    "violation",
  ],
  [
    "using namespace",
    "using namespace std; void f(){sort(a,b);}",
    "std::sort",
    "violation",
  ],
  [
    "nested directive",
    "void f(){using namespace std; sort(a,b);}",
    "std::sort",
    "violation",
  ],
  [
    "own qualified function",
    "namespace custom{void sort(){}} void f(){custom::sort();}",
    "std::sort",
    "safe",
  ],
  [
    "own nested namespace",
    "namespace a::b{void sort(){}} void f(){a::b::sort();}",
    "std::sort",
    "safe",
  ],
  [
    "own namespace alias",
    "namespace custom{void sort(){}} namespace mine=custom; void f(){mine::sort();}",
    "std::sort",
    "safe",
  ],
  ["member callable", "void f(){obj.sort();}", "std::sort", "pass"],
  ["pointer member callable", "void f(){obj->sort();}", "std::sort", "pass"],
  ["local callable", "void f(){auto sort=[](){};sort();}", "std::sort", "safe"],
  ["local integer", "void f(){int sort=1;}", "std::sort", "pass"],
  ["own class declaration", "struct sort{};", "std::sort", "pass"],
  ["function declaration", "void sort();", "std::sort", "pass"],
  ["unused address", "void f(){auto x=&std::sort;}", "std::sort", "pass"],
  ["unused reference", "void f(){auto x=std::sort;}", "std::sort", "pass"],
  [
    "include swap only",
    "#include <algorithm>\nvoid f(){std::swap(a,b);}",
    "std::sort",
    "pass",
  ],
  [
    "different standard algorithm",
    "void f(){std::stable_sort(a,b);}",
    "std::sort",
    "pass",
  ],
  [
    "call after raw literal",
    'auto s=R"(unused)";void f(){std::sort(a,b);}',
    "std::sort",
    "violation",
  ],
  [
    "multiline arguments",
    "void f(){std::sort(\na,\nb);}",
    "std::sort",
    "violation",
  ],
  ["type value", "std::vector<int> data;", "std::vector", "violation"],
  [
    "type parameter",
    "void f(std::vector<int> data);",
    "std::vector",
    "violation",
  ],
  ["type return", "std::vector<int> f();", "std::vector", "violation"],
  [
    "member type",
    "struct A{std::vector<int> values;};",
    "std::vector",
    "violation",
  ],
  [
    "nested type",
    "std::vector<std::vector<int>> data;",
    "std::vector",
    "violation",
  ],
  ["type alias", "using Values=std::vector<int>;", "std::vector", "violation"],
  [
    "typedef type",
    "typedef std::vector<int> Values;",
    "std::vector",
    "violation",
  ],
  [
    "cast type",
    "auto p=static_cast<std::vector<int>*>(raw);",
    "std::vector",
    "violation",
  ],
  [
    "sizeof type",
    "auto n=sizeof(std::vector<int>);",
    "std::vector",
    "violation",
  ],
  ["type in string", 'auto s="std::vector<int>";', "std::vector", "pass"],
  ["type comment", "// std::vector<int> values;", "std::vector", "pass"],
  ["own vector type", "custom::vector<int> values;", "std::vector", "safe"],
  ["own vector class", "struct vector{};", "std::vector", "pass"],
  [
    "object macro",
    "#define ORDER std::sort\nvoid f(){ORDER(a,b);}",
    "std::sort",
    "violation",
  ],
  [
    "unused object macro",
    "#define ORDER std::sort\nvoid f(){}",
    "std::sort",
    "safe",
  ],
  [
    "macro comment",
    "// #define ORDER std::sort\nvoid f(){}",
    "std::sort",
    "pass",
  ],
  [
    "macro string",
    'const char* s="#define ORDER std::sort";',
    "std::sort",
    "pass",
  ],
  ["positive keyword", "void f(){goto done; done:;}", "goto", "violation"],
  ["keyword comment", "// goto label", "goto", "pass"],
  ["keyword string", 'auto s="goto label";', "goto", "pass"],
  ["keyword identifier", "int goto_count;", "goto", "pass"],
  ["allocation new", "void f(){auto p=new int;}", "new", "violation"],
  ["allocation array", "void f(){auto p=new int[4];}", "new", "violation"],
  ["deallocation delete", "void f(){delete p;}", "delete", "violation"],
  ["array delete", "void f(){delete[] p;}", "delete", "violation"],
  ["keyword return", "int f(){return 1;}", "return", "violation"],
  [
    "novel user function",
    "void f(){forbidden_operation();}",
    "forbidden_operation",
    "violation",
  ],
  [
    "novel namespace function",
    "void f(){tool::forbidden_operation();}",
    "tool::forbidden_operation",
    "violation",
  ],
  ["novel type", "tool::Forbidden value;", "tool::Forbidden", "violation"],
  [
    "novel type in template",
    "Holder<tool::Forbidden> value;",
    "tool::Forbidden",
    "violation",
  ],
  ["C allocation", "void f(){malloc(5);}", "malloc", "violation"],
  ["C deallocation", "void f(){free(p);}", "free", "violation"],
  ["formatted output", 'void f(){printf("x");}', "printf", "violation"],
  ["formatted input", 'void f(){scanf("%d",&x);}', "scanf", "violation"],
  ["file open", 'void f(){fopen("x","r");}', "fopen", "violation"],
  ["process call", 'void f(){system("echo x");}', "system", "violation"],
  ["socket call", "void f(){socket(0,0,0);}", "socket", "violation"],
  [
    "qualified allocation",
    "void f(){std::malloc(4);}",
    "std::malloc",
    "violation",
  ],
  [
    "qualified deallocation",
    "void f(){std::free(p);}",
    "std::free",
    "violation",
  ],
  [
    "stable algorithm call",
    "void f(){std::stable_sort(a,b);}",
    "std::stable_sort",
    "violation",
  ],
  [
    "search algorithm call",
    "void f(){std::lower_bound(a,b,x);}",
    "std::lower_bound",
    "violation",
  ],
  ["string type", "std::string value;", "std::string", "violation"],
  ["queue type", "std::queue<int> value;", "std::queue", "violation"],
  ["map type", "std::map<int,int> value;", "std::map", "violation"],
  ["set type", "std::set<int> value;", "std::set", "violation"],
  [
    "smart owner type",
    "std::unique_ptr<int> value;",
    "std::unique_ptr",
    "violation",
  ],
  ["deque type", "std::deque<int> value;", "std::deque", "violation"],
  ["empty source", "", "std::sort", "pass"],
  ["empty body", "void f(){}", "std::sort", "pass"],
  ["adjacent strings", 'auto s="std::" "sort";', "std::sort", "pass"],
  ["wide string", 'auto s=L"std::sort(a,b)";', "std::sort", "pass"],
  ["UTF8 string", 'auto s=u8"std::sort(a,b)";', "std::sort", "pass"],
  [
    "raw delimiter with quote",
    'auto s=R"tag("std::sort")tag";',
    "std::sort",
    "pass",
  ],
];
export const hardRuleScenarioCount = cases.length;
for (const [name, source, ban, expected] of cases) {
  test("hard-rule catalog: " + name, () => {
    const row = evaluateHardRules({
      solution: "synthetic",
      statement: "Follow the constraint.",
      source,
      constraints: [
        {
          id: "ban",
          text:
            (name.startsWith("unused ") ? "Do not call `" : "Do not use `") +
            ban +
            "`.",
          deductionTenths: 10,
        },
      ],
    }).evaluations[0];
    assert.ok(row);
    if (expected === "safe") assert.notEqual(row.verdict, "violation");
    else assert.equal(row.verdict, expected);
    for (const e of row.evidence)
      assert.equal(source.split(/\r?\n/)[e.line - 1], e.text);
    if (row.verdict !== "violation") assert.deepEqual(row.evidence, []);
  });
}
