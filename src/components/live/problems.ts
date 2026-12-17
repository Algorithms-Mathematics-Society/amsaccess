// Example problems for the interactive workspace. The solutions are real: each
// one was compiled and checked against its samples before it was added here.

export type Block = { heading?: string; text: string };
export type Sample = { input: string; output: string };
export type Problem = {
  label: string;
  title: string;
  points: number;
  seconds: number;
  memory: number;
  tests: number;
  runtime: number;
  used: number;
  statement: Block[];
  constraints: string[];
  samples: Sample[];
  code: string;
};

/** Text markup: *a_i* is a variable with a subscript, 10^5^ a power, **word** strong. */
export const problems: Problem[] = [
  {
    "label": "A",
    "title": "Badge Scanner",
    "seconds": 1,
    "memory": 256,
    "tests": 18,
    "runtime": 41,
    "used": 4,
    "statement": [
      {
        "text": "A badge reader logs *n* scans, each an employee number. Print how many different employees entered the building today."
      },
      {
        "heading": "Input",
        "text": "The first line contains *n*. The second line contains *n* integers *b_i*."
      },
      {
        "heading": "Output",
        "text": "The number of distinct values among *b_1*, …, *b_n*."
      },
      {
        "heading": "Note",
        "text": "In the first example, employees 8, 17 and 41 entered, so the answer is **3**."
      }
    ],
    "constraints": [
      "1 ≤ *n* ≤ 2 · 10^5^",
      "1 ≤ *b_i* ≤ 10^9^"
    ],
    "samples": [
      {
        "input": "6\n41 17 41 8 17 41",
        "output": "3"
      },
      {
        "input": "1\n500",
        "output": "1"
      }
    ],
    "points": 100,
    "code": "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    int n;\n    cin >> n;\n    vector<int> b(n);\n    for (auto& x : b) cin >> x;\n    sort(b.begin(), b.end());\n    cout << unique(b.begin(), b.end()) - b.begin() << '\\n';\n}"
  },
  {
    "label": "B",
    "title": "Calm Readings",
    "seconds": 1,
    "memory": 256,
    "tests": 32,
    "runtime": 35,
    "used": 4,
    "statement": [
      {
        "text": "A seismograph records *n* readings *a_1*, *a_2*, …, *a_n*, one per minute. A stretch of consecutive readings is **calm** if its largest and smallest readings differ by at most *k*."
      },
      {
        "text": "Find the length of the longest calm stretch."
      },
      {
        "heading": "Input",
        "text": "The first line contains two integers *n* and *k*. The second line contains *n* integers *a_1*, …, *a_n*."
      },
      {
        "heading": "Output",
        "text": "Print one integer: the length of the longest calm stretch."
      },
      {
        "heading": "Note",
        "text": "In the first example, the readings 7, 6, 9, 8 form a calm stretch of length **4**, since 9 - 6 = 3 ≤ *k*. No stretch of length 5 is calm."
      }
    ],
    "constraints": [
      "1 ≤ *n* ≤ 2 · 10^5^",
      "0 ≤ *k* ≤ 10^9^",
      "0 ≤ *a_i* ≤ 10^9^"
    ],
    "samples": [
      {
        "input": "8 3\n5 7 6 9 8 12 11 10",
        "output": "4"
      },
      {
        "input": "5 0\n4 4 4 2 4",
        "output": "3"
      }
    ],
    "points": 100,
    "code": "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    int n;\n    long long k;\n    cin >> n >> k;\n    vector<long long> a(n);\n    for (auto& x : a) cin >> x;\n    deque<int> hi, lo;  // monotonic: window max / min candidates\n    int best = 0;\n    for (int l = 0, r = 0; r < n; ++r) {\n        while (!hi.empty() && a[hi.back()] <= a[r]) hi.pop_back();\n        while (!lo.empty() && a[lo.back()] >= a[r]) lo.pop_back();\n        hi.push_back(r);\n        lo.push_back(r);\n        while (a[hi.front()] - a[lo.front()] > k) {  // shrink until calm\n            ++l;\n            if (hi.front() < l) hi.pop_front();\n            if (lo.front() < l) lo.pop_front();\n        }\n        best = max(best, r - l + 1);\n    }\n    cout << best << '\\n';\n}"
  },
  {
    "label": "C",
    "title": "Ticket Windows",
    "seconds": 1,
    "memory": 256,
    "tests": 30,
    "runtime": 87,
    "used": 7,
    "statement": [
      {
        "text": "A railway station opens *m* ticket windows at time 0. There are *n* travellers in one queue, and serving traveller *i* takes *t_i* minutes."
      },
      {
        "text": "Travellers are served in queue order. Whenever a window is free, the next traveller walks to it immediately."
      },
      {
        "heading": "Input",
        "text": "The first line contains *n* and *m*. The second line contains *t_1*, …, *t_n*."
      },
      {
        "heading": "Output",
        "text": "One integer: the minute at which every traveller has been served."
      }
    ],
    "constraints": [
      "1 ≤ *n*, *m* ≤ 2 · 10^5^",
      "1 ≤ *t_i* ≤ 10^9^"
    ],
    "samples": [
      {
        "input": "5 2\n3 1 4 1 5",
        "output": "9"
      },
      {
        "input": "4 3\n2 2 2 2",
        "output": "4"
      }
    ],
    "points": 100,
    "code": "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    int n, m;\n    cin >> n >> m;\n\n    // Each window is keyed by the time it next becomes free.\n    priority_queue<long long, vector<long long>, greater<>> freeAt;\n    for (int i = 0; i < m; ++i) freeAt.push(0);\n\n    long long last = 0;\n    for (int i = 0; i < n; ++i) {\n        long long t;\n        cin >> t;\n        long long start = freeAt.top();\n        freeAt.pop();\n        freeAt.push(start + t);\n        last = max(last, start + t);\n    }\n    cout << last << '\\n';\n}"
  },
  {
    "label": "D",
    "title": "Relay Stations",
    "seconds": 2,
    "memory": 256,
    "tests": 40,
    "runtime": 212,
    "used": 31,
    "statement": [
      {
        "text": "There are *n* relay stations joined by *m* two-way links, each with a delay in milliseconds. A message starts at station 1."
      },
      {
        "text": "For every station, print the smallest total delay needed to reach it, or -1 if it cannot be reached."
      },
      {
        "heading": "Input",
        "text": "The first line contains *n* and *m*. Each of the next *m* lines contains *u*, *v* and *w*: a link between *u* and *v* with delay *w*."
      },
      {
        "heading": "Output",
        "text": "One line with *n* integers, for stations 1 to *n*."
      }
    ],
    "constraints": [
      "1 ≤ *n*, *m* ≤ 2 · 10^5^",
      "1 ≤ *w* ≤ 10^9^"
    ],
    "samples": [
      {
        "input": "4 4\n1 2 5\n2 3 2\n1 3 9\n3 4 1",
        "output": "0 5 7 8"
      },
      {
        "input": "3 1\n1 2 4",
        "output": "0 4 -1"
      }
    ],
    "points": 100,
    "code": "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    int n, m;\n    cin >> n >> m;\n    vector<vector<pair<int, int>>> links(n + 1);\n    while (m--) {\n        int u, v, w;\n        cin >> u >> v >> w;\n        links[u].push_back({v, w});\n        links[v].push_back({u, w});\n    }\n    vector<long long> delay(n + 1, LLONG_MAX);\n    priority_queue<pair<long long, int>> next;  // nearest first\n    next.push({-(delay[1] = 0), 1});\n    while (!next.empty()) {\n        auto [d, u] = next.top();\n        next.pop();\n        if (-d > delay[u]) continue;\n        for (auto [v, w] : links[u])\n            if (w - d < delay[v]) next.push({-(delay[v] = w - d), v});\n    }\n    for (int i = 1; i <= n; ++i)\n        cout << (delay[i] == LLONG_MAX ? -1 : delay[i]) << ' ';\n}"
  },
  {
    "label": "E",
    "title": "Cargo Partition",
    "seconds": 1,
    "memory": 256,
    "tests": 36,
    "runtime": 64,
    "used": 5,
    "statement": [
      {
        "text": "A freight train has *n* wagons with weights *w_1*, …, *w_n*. Split the train into exactly *k* consecutive groups so that the heaviest group is as light as possible, and print that weight."
      },
      {
        "heading": "Input",
        "text": "The first line contains *n* and *k*. The second line contains *w_1*, …, *w_n*."
      },
      {
        "heading": "Output",
        "text": "One integer: the weight of the heaviest group in the best split."
      },
      {
        "heading": "Note",
        "text": "In the first example, the best split is 7, 2, 5 and 10, 8. The heavier group weighs **18**."
      }
    ],
    "constraints": [
      "1 ≤ *k* ≤ *n* ≤ 2 · 10^5^",
      "1 ≤ *w_i* ≤ 10^9^"
    ],
    "samples": [
      {
        "input": "5 2\n7 2 5 10 8",
        "output": "18"
      },
      {
        "input": "4 4\n3 1 4 1",
        "output": "4"
      }
    ],
    "points": 100,
    "code": "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    int n, k;\n    cin >> n >> k;\n    vector<long long> w(n);\n    for (auto& x : w) cin >> x;\n    long long low = *max_element(w.begin(), w.end());\n    long long high = accumulate(w.begin(), w.end(), 0LL);\n    while (low < high) {  // smallest limit that needs at most k groups\n        long long limit = (low + high) / 2, load = 0;\n        int groups = 1;\n        for (long long x : w) {\n            if (load + x > limit) {\n                ++groups;\n                load = 0;\n            }\n            load += x;\n        }\n        if (groups <= k) high = limit;\n        else low = limit + 1;\n    }\n    cout << low << '\\n';\n}"
  }
];
