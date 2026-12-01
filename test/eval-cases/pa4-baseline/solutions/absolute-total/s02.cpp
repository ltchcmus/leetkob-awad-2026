#include <iostream>
int mapped(int x) { return x < 0 ? -x : x; }
void combine(int& total, int value) { total += value; }
int main() { int n; std::cin >> n; int total = 0;
    for (int i = 0; i < n; ++i) { int x; std::cin >> x; combine(total, mapped(x)); }
    std::cout << total;
}
