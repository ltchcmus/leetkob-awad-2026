#include <iostream>
int mapped(int x) { return x % 2 == 0 ? 1 : 0; }
void combine(int& total, int value) { total += value; }
// A comment may mention std::vector or while without using them.
void fold(int n, int& total) {
    if (n <= 0) return;
    int x; std::cin >> x;
    combine(total, mapped(x));
    fold(n - 1, total);
}
int main() { int n; std::cin >> n; int total = 0; fold(n, total); std::cout << total; }
