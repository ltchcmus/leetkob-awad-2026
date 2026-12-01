#include <vector>
#include <iostream>
int mapped(int x) { return x * x; }
void combine(int& total, int value) { if (value > total) total = value; }
int main() { int n; std::cin >> n; int total = 0;
    using Items = std::vector<int>;
    Items values(n);
    for (int& x : values) std::cin >> x;
    for (int value : values) combine(total, mapped(value));
    std::cout << total;
}
